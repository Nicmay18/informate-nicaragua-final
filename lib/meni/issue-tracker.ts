/**
 * MENI — Seguimiento de estado de observaciones entre evaluaciones.
 * ================================================================
 * Problema que resuelve: MENI volvía a emitir la misma observación aunque
 * el periodista ya la hubiera atendido, porque cada evaluación era
 * "ciega" al historial. Este módulo da a cada QualityGateIssue una
 * `issueKey` estable (categoría + evidencia normalizada) y permite
 * comparar la evaluación actual contra la anterior del MISMO contenido
 * (mismo articleHash) para marcar NUEVA / PERSISTENTE / RESUELTA.
 *
 * Reglas:
 *  - La comparación solo es válida dentro del mismo articleHash: si el
 *    contenido cambió, las claves ya no describen el mismo texto.
 *  - Es una capa de TRATAMIENTO de la observación, nunca de supresión:
 *    una observación RESUELTA no se re-emite como pendiente, pero el
 *    registro queda en la bitácora para trazabilidad.
 *  - Funciones puras: la persistencia/consulta de Firestore vive en
 *    decision-log.ts.
 */
import { createHash } from 'crypto';
import type { QualityGateIssue } from './quality-gate/types';

/** Normaliza texto para que la clave sea estable ante reformateos menores. */
function normClave(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Clave estable de una observación: categoría + mensaje/evidencia
 * normalizados. Dos emisiones de la misma regla sobre la misma evidencia
 * producen la misma clave aunque cambie la redacción del mensaje.
 */
export function issueKey(issue: QualityGateIssue): string {
  const base = normClave(issue.evidencia || issue.mensaje || '');
  const h = createHash('sha1').update(`${issue.categoria}|${base}`).digest('hex').slice(0, 12);
  return `${issue.categoria}:${h}`;
}

/** Asigna `issueKey` a todas las issues (idempotente). */
export function withIssueKeys(issues: QualityGateIssue[]): QualityGateIssue[] {
  return issues.map((i) => (i.issueKey ? i : { ...i, issueKey: issueKey(i) }));
}

export type IssueEstado = NonNullable<QualityGateIssue['estado']>;

/**
 * Compara las issues actuales contra las claves de la evaluación anterior
 * del mismo artículo. Devuelve el mapa clave → estado.
 * Las claves anteriores ausentes hoy se reportan como RESUELTA por el
 * llamador si lo necesita (aquí solo se clasifican las presentes).
 */
export function computeIssueStates(
  current: QualityGateIssue[],
  previousKeys: ReadonlySet<string>,
): Map<string, IssueEstado> {
  const states = new Map<string, IssueEstado>();
  for (const issue of current) {
    if (!issue.issueKey) continue;
    states.set(issue.issueKey, previousKeys.has(issue.issueKey) ? 'PERSISTENTE' : 'NUEVA');
  }
  return states;
}

/** Claves de la evaluación anterior que ya no aparecen → RESUELTA. */
export function resolvedIssueKeys(
  current: QualityGateIssue[],
  previousKeys: ReadonlySet<string>,
): string[] {
  const currentKeys = new Set(current.map((i) => i.issueKey).filter(Boolean) as string[]);
  return [...previousKeys].filter((k) => !currentKeys.has(k));
}
