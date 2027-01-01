import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from '@/lib/logger';
import type { MeniResult } from '@/lib/meni';
import type { SupervisorDecision } from '@/lib/supervisor/types';
import type { FactualitySignal } from './factuality-signals';
import { sanitizeForFirestore } from './guardar-con-meni';
import { issueKey, computeIssueStates, resolvedIssueKeys } from '@/lib/meni/issue-tracker';
import type { QualityGateIssue } from '@/lib/meni/quality-gate/types';

/**
 * BITÁCORA PERSISTENTE DE DECISIONES EDITORIALES (P1-1, Fase B)
 *
 * Cada evaluación de MENI + Supervisor deja un registro en
 * `meni_decision_log` INCLUSO cuando la nota nunca llega a `noticias`
 * (rechazos, bloqueos, errores de guardado).
 *
 * Diseño:
 * - writeDecisionLog: lo llama guardarConMeni siempre (fire-and-forget).
 *   Nunca lanza excepción — la observabilidad no puede romper publicación.
 * - updateDecisionLog: lo llama la ruta con el resultado final
 *   (SAVED / REJECTED + etapa que bloqueó).
 * - No guarda contenido completo, secretos ni PII: solo metadatos,
 *   scores, códigos de gate y motivos truncados.
 */

const COLLECTION = 'meni_decision_log';
const truncate = (s: unknown, n = 240) =>
  typeof s === 'string' ? (s.length > n ? s.slice(0, n) + '…' : s) : s;

export function newAttemptId(): string {
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface DecisionLogInput {
  attemptId: string;
  input: { titulo?: string; resumen?: string; contenido?: string; categoria?: string; slug?: string };
  meni: MeniResult;
  supervisor: SupervisorDecision;
  factualitySignals: FactualitySignal[];
  aiArtifactsRemoved: boolean;
}

/** Escribe el registro de decisión. Nunca lanza. */
export async function writeDecisionLog(
  db: Firestore,
  e: DecisionLogInput,
): Promise<void> {
  try {
    const qg = e.meni.qualityGate;
    const supervisorIssues = (e.supervisor.issues ?? []).map((i) => ({
      severity: i.severity,
      domain: i.domain,
      problem: truncate(i.problem, 160),
    }));

    // Estado de observaciones vs. la evaluación anterior del MISMO artículo
    // (mismo slug). Permite responder "¿la observación ya fue atendida?":
    // las claves presentes en ambas son PERSISTENTE, las nuevas NUEVA y
    // las que desaparecieron quedan registradas como RESUELTA en la
    // bitácora — nunca se re-emiten como si fueran nuevas.
    const issueStates: Record<string, string> = {};
    let resueltas: string[] = [];
    let currentKeys: string[] = [];
    try {
      const prev = await previousIssueKeys(db, e.input.slug, e.attemptId);
      const issues = (qg?.issues ?? []) as QualityGateIssue[];
      currentKeys = issues.map((i) => i.issueKey ?? issueKey(i));
      const states = computeIssueStates(
        issues.map((i) => ({ ...i, issueKey: i.issueKey ?? issueKey(i) })),
        prev,
      );
      for (const [k, v] of states) issueStates[k] = v;
      resueltas = resolvedIssueKeys(
        issues.map((i) => ({ ...i, issueKey: i.issueKey ?? issueKey(i) })),
        prev,
      );
    } catch {
      // La comparación de estados es observabilidad: nunca bloquea el log.
    }
    const doc = sanitizeForFirestore({
      attemptId: e.attemptId,
      at: FieldValue.serverTimestamp(),
      input: {
        titulo: truncate(e.input.titulo, 140),
        categoria: e.input.categoria ?? null,
        slug: e.input.slug ?? null,
        contenidoLen: (e.input.contenido || '').length,
      },
      meni: {
        score: e.meni.scoreFinal ?? null,
        aprobado: e.meni.aprobado ?? null,
        calificacion: e.meni.calificacion ?? null,
        recomendacion: e.meni.recomendacionEditorial ?? null,
        version: e.meni.meniVersion ?? null,
        articleHash: e.meni.articleHash ?? null,
        adnNI: e.meni.editorialDna?.adnNI ?? null,
      },
      qualityGate: qg
        ? {
            bloqueado: qg.bloqueado ?? null,
            motivosBloqueo: (qg.motivosBloqueo ?? []).slice(0, 8),
            blockingIssues: (qg.issues ?? [])
              .filter((i) => i.severidad === 'blocking')
              .map((i) => truncate(`${i.categoria}: ${i.mensaje}`, 120))
              .slice(0, 8),
            transcripcionPct: qg.explanationIndex?.porcentajeTranscripcion ?? null,
            issueKeys: currentKeys.slice(0, 20),
            issueStates: Object.keys(issueStates).length ? issueStates : null,
            resueltas: resueltas.length ? resueltas.slice(0, 20) : null,
            duplicado: (qg.issues ?? []).some(
              (i) => /duplic/i.test(JSON.stringify(i)),
            ) || null,
          }
        : null,
      factuality: e.factualitySignals.map((s) => ({
        code: s.code,
        severity: s.severity,
        evidence: truncate(s.evidence, 160),
      })),
      aiArtifactsRemoved: e.aiArtifactsRemoved,
      supervisor: {
        verdict: e.supervisor.verdict,
        resultingState: e.supervisor.resultingState ?? null,
        reason: truncate(e.supervisor.reason, 300),
        confidence: e.supervisor.confidence ?? null,
        decisionId: e.supervisor.decisionId ?? null,
        issues: supervisorIssues.slice(0, 10),
      },
      // La ruta actualiza estos campos con el resultado final.
      result: 'EVALUATED',
      savedArticleId: null,
      blockingStage: null,
      blockingReason: null,
    }) as Record<string, unknown> | undefined;
    if (doc) await db.collection(COLLECTION).doc(e.attemptId).set(doc);
  } catch (err) {
    logger.warn('[decision-log] no se pudo escribir la bitácora', { attemptId: e.attemptId, error: String(err) });
  }
}

/**
 * Devuelve las issueKeys de la evaluación anterior del mismo artículo
 * (mismo slug, distinto attemptId), o set vacío si no hay historial.
 * Consulta acotada y sin índice compuesto: filtra por slug y ordena en
 * memoria. Solo lectura; los errores los absorbe el llamador.
 */
async function previousIssueKeys(
  db: Firestore,
  slug: string | undefined,
  attemptId: string,
): Promise<Set<string>> {
  if (!slug) return new Set();
  const snap = await db
    .collection(COLLECTION)
    .where('input.slug', '==', slug)
    .limit(10)
    .get();
  const prev = snap.docs
    .filter((d) => d.id !== attemptId)
    .map((d) => ({ at: (d.data() as { at?: unknown }).at, keys: (d.data() as { qualityGate?: { issueKeys?: unknown } }).qualityGate?.issueKeys }))
    .filter((d) => Array.isArray(d.keys) && d.keys.length > 0)
    .sort((a, b) => {
      const ta = a.at && typeof (a.at as { toMillis?: () => number }).toMillis === 'function' ? (a.at as { toMillis: () => number }).toMillis() : 0;
      const tb = b.at && typeof (b.at as { toMillis?: () => number }).toMillis === 'function' ? (b.at as { toMillis: () => number }).toMillis() : 0;
      return tb - ta;
    });
  const keys = prev[0]?.keys as string[] | undefined;
  return new Set(keys ?? []);
}

/** Actualiza el registro con el resultado final del intento. Nunca lanza. */
export async function updateDecisionLog(
  db: Firestore,
  attemptId: string,
  patch: {
    result: 'SAVED' | 'REJECTED' | 'EVALUATED';
    savedArticleId?: string | null;
    blockingStage?: 'CONTENT_INTEGRITY' | 'MENI' | 'SUPERVISOR' | 'SAVE_ERROR' | null;
    blockingReason?: string | null;
  },
): Promise<void> {
  try {
    const data = sanitizeForFirestore({ ...patch, resultAt: FieldValue.serverTimestamp() }) as Record<string, unknown> | undefined;
    if (data) await db.collection(COLLECTION).doc(attemptId).set(data, { merge: true });
  } catch (err) {
    logger.warn('[decision-log] no se pudo actualizar la bitácora', { attemptId, error: String(err) });
  }
}
