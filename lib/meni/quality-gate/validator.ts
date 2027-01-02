/**
 * MENI Quality Gate — Validator
 * =============================
 * Extrae entidades y detecta problemas de contradicción, cronología,
 * coherencia, terminología, precisión, lenguaje y sensacionalismo.
 */

import type { EntityMap, QualityGateIssue } from './types';
import { htmlToPlainText } from '@/lib/utils/html-text';
import { getPerfilEditorial } from '../editorial-profiles';
import {
  TERMINOLOGY_VARIANTS,
  FILLER_WORDS,
  SENSATIONALIST_PHRASES,
  SENSATIONALIST_WARNING_TERMS,
  UNSUPPORTED_CLAIM_PATTERNS,
  CHRONOLOGY_CONTRADICTION_PATTERNS,
} from './rules';

export function stripHtml(html: string): string {
  return htmlToPlainText(html || '');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INSTITUCIONES_CONOCIDAS = [
  'policía nacional', 'ministerio de salud', 'minsa', 'ejército de nicaragua',
  'cruz roja', 'bomberos', 'alcaldía', 'ineter', 'mined', 'corte suprema',
  'asamblea nacional', 'sinapred', 'meter',
];

export function extractEntities(textoPlano: string): EntityMap {
  const texto = textoPlano;

  const edades = Array.from(texto.matchAll(/\b(\d{1,3})\s*años\b/gi)).map((m) => m[1]);
  const fechas = Array.from(
    texto.matchAll(/\b(\d{1,2}\s+de\s+[a-záéíóú]+(?:\s+del?\s+\d{4})?)\b/gi)
  ).map((m) => m[1]);
  const horas = Array.from(texto.matchAll(/\b(\d{1,2}:\d{2}\s*(?:am|pm|AM|PM)?)\b/g)).map((m) => m[1]);
  const cantidades = Array.from(texto.matchAll(/\b(\d+)\s*(personas|heridos|fallecidos|muertos|vehículos|víctimas)\b/gi)).map(
    (m) => `${m[1]} ${m[2]}`
  );
  const nombres = Array.from(
    texto.matchAll(/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})\b/g)
  ).map((m) => m[1]);
  const institucionesEncontradas = INSTITUCIONES_CONOCIDAS.filter((i) =>
    texto.toLowerCase().includes(i)
  );
  const lugares = Array.from(
    texto.matchAll(/\b(?:en|de)\s+(Managua|León|Granada|Masaya|Chinandega|Estelí|Matagalpa|Rivas|Jinotega|Boaco|Carazo|Chontales|Madriz|Nueva Segovia|Río San Juan|Bluefields|RACCS|RACCN)\b/g)
  ).map((m) => m[1]);

  return {
    edades: [...new Set(edades)],
    fechas: [...new Set(fechas)],
    horas: [...new Set(horas)],
    cantidades: [...new Set(cantidades)],
    nombres: [...new Set(nombres)],
    instituciones: [...new Set(institucionesEncontradas)],
    lugares: [...new Set(lugares)],
  };
}

function extraerEdadesPorPersona(texto: string): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  // Case-sensitive (sin flag i): los nombres propios en español SIEMPRE empiezan
  // con mayúscula. Con flag i, frases como "Su madre" eran capturadas como nombres
  // de persona, causando falsos positivos de contradicción cuando dos madres
  // distintas tenían edades distintas.
  const nameAgePattern = /([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})[^.!?\d]{0,80}(\d{1,3})\s*años/g;
  const matches = Array.from(texto.matchAll(nameAgePattern));
  for (const m of matches) {
    const nombre = m[1].trim();
    const edad = m[2];
    if (nombre && edad) {
      const set = map.get(nombre) || new Set();
      set.add(edad);
      map.set(nombre, set);
    }
  }
  return map;
}

// Heurística multi-evento: notas que consolidan varios sucesos/lugares.
// En ellas, los mismos patrones pueden pertenecer a entidades distintas y
// las reglas de contradicción deben bajar de severidad para no bloquear
// coberturas legítimas de varios casos.
function esNotaMultiEvento(entidades: EntityMap, textoPlano: string): boolean {
  const incidentes = (textoPlano.match(/\b(?:accidente|choque|colisi[oó]n|atropell\w*|volcadura|incidente|siniestro)\b/gi) || []).length;
  return incidentes >= 3 || entidades.lugares.length >= 3;
}

/**
 * Localiza la evidencia dentro del texto plano (los saltos de línea de
 * htmlToPlainText corresponden a bloques HTML → cada chunk ≈ un párrafo).
 * Devuelve el índice 1-based del párrafo, o undefined si no se encuentra.
 */
export function parrafoDeEvidencia(textoPlano: string, evidencia: string): number | undefined {
  const needle = (evidencia || '').toLowerCase().trim().slice(0, 60);
  if (!needle) return undefined;
  const chunks = textoPlano.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const idx = chunks.findIndex((c) => c.toLowerCase().includes(needle));
  return idx >= 0 ? idx + 1 : undefined;
}

// Marcadores geográficos/horarios: si cada hora del texto aparece en un
// contexto que nombra un territorio o zona horaria distinta, las horas NO
// son contradictorias — son la misma medianoche/madrugada en husos
// diferentes (caso real: nota "El 2027 ya llegó a varios países").
const RE_GEO_HORA = /\b(?:argentina|bolivia|brasil|canad[aá]|chile|china|colombia|costa\s+ríca|cuba|ecuador|el\s+salvador|españa|estados\s+unidos|francia|guatemala|honduras|india|inglaterra|italia|jap[oó]n|kiribati|m[eé]xico|nueva\s+zelanda|paraguay|per[uú]|portugal|puerto\s+rico|rep[uú]blica\s+dominicana|reino\s+unido|samoa|uruguay|venezuela|vanuatu|zona\s+horaria|husos\s+horarios?|horario\s+de\s+verano|medianoche|madrugada|hora\s+local|utc\s*[+-]\s*\d+)\b/gi;

function horasEnTerritoriosDistintos(textoPlano: string, horas: string[]): boolean {
  if (horas.length <= 2) return false;
  const lower = textoPlano.toLowerCase();
  const geos = new Set<string>();
  for (const h of horas) {
    const idx = lower.indexOf(h.toLowerCase());
    if (idx === -1) continue;
    const ctx = lower.slice(Math.max(0, idx - 140), idx + h.length + 140);
    for (const m of ctx.matchAll(RE_GEO_HORA)) geos.add(m[0].toLowerCase());
  }
  // Declaración explícita de múltiples husos/horarios en el artículo.
  const declaraHusos = /\b(?:huso\s+horario|zona\s+horaria|horarios?\s+locales|medianoche\s+llega\s+primero|horas?\s+locales)\b/i.test(textoPlano);
  return geos.size >= 2 || (declaraHusos && geos.size >= 1);
}

// Si entre el desenlace mortal y la acción posterior aparece un nombre propio
// nuevo, probablemente son personas distintas (falso positivo típico en notas
// multi-caso: "Juan falleció... luego María fue trasladada").
function posiblePersonaDistinta(span: string): boolean {
  const delim = /\b(?:luego|posteriormente|despu[eé]s|m[aá]s\s+tarde|al\s+d[ií]a\s+siguiente|d[ií]as?\s+despu[eé]s)\b/i.exec(span)
    || /\bel\s+\d{1,2}\s+de\s+[a-záéíóúñ]+\b/i.exec(span);
  const accion = /\b(?:fue\s+trasladad\w*|fueron\s+trasladad\w*|trasladaron|ingresad\w*|hospitalizad\w*|atendid[oa]s?|intervenid[oa]s?)\b/i.exec(span);
  if (!delim || !accion || accion.index <= delim.index) return false;
  const entre = span.slice(delim.index + delim[0].length, accion.index);
  return /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{3,}\b/.test(entre);
}

export function detectInternalContradictions(entidades: EntityMap, textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  const multiEvento = esNotaMultiEvento(entidades, textoPlano);

  const edadesPorPersona = extraerEdadesPorPersona(textoPlano);
  for (const [nombre, edades] of edadesPorPersona) {
    if (edades.size > 1) {
      const lista = Array.from(edades).join(' / ');
      issues.push({
        categoria: 'contradiccion',
        severidad: multiEvento ? 'warning' : 'blocking',
        mensaje: multiEvento
          ? `La persona "${nombre}" aparece con edades distintas: ${lista}. Nota multi-evento: verificar si son personas distintas con el mismo nombre.`
          : `La persona "${nombre}" aparece con edades distintas: ${lista}`,
        evidencia: lista,
        parrafo: parrafoDeEvidencia(textoPlano, nombre),
        corregible: false,
      });
    }
  }

  if (entidades.horas.length > 2) {
    const multiTerritorio = horasEnTerritoriosDistintos(textoPlano, entidades.horas);
    issues.push({
      categoria: 'contradiccion',
      // Horas en territorios/zona horaria distintos NO son contradictorias:
      // bajan a 'info' con mensaje explicativo (trazabilidad, no veto).
      severidad: multiEvento || multiTerritorio ? 'info' : 'warning',
      mensaje: multiTerritorio
        ? `Varias horas corresponden a territorios o zona horaria distintos — verificar, no son necesariamente contradictorias: ${entidades.horas.join(' / ')}`
        : `Se mencionan varias horas distintas, verificar consistencia: ${entidades.horas.join(' / ')}`,
      evidencia: entidades.horas.join(', '),
      parrafo: parrafoDeEvidencia(textoPlano, entidades.horas[0]),
      corregible: false,
    });
  }

  return issues;
}

export function detectCrossContradictions(
  entidadesFuente: EntityMap,
  entidadesGeneradas: EntityMap
): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];

  if (
    entidadesFuente.edades.length === 1 &&
    entidadesGeneradas.edades.length === 1 &&
    entidadesFuente.edades[0] !== entidadesGeneradas.edades[0]
  ) {
    issues.push({
      categoria: 'contradiccion',
      severidad: 'blocking',
      mensaje: `La edad cambió respecto a la fuente: fuente=${entidadesFuente.edades[0]} años, generado=${entidadesGeneradas.edades[0]} años`,
      corregible: false,
    });
  }

  if (
    entidadesFuente.cantidades.length > 0 &&
    entidadesGeneradas.cantidades.length > 0 &&
    entidadesFuente.cantidades.join('|') !== entidadesGeneradas.cantidades.join('|')
  ) {
    // Agregación válida: "3 heridos" + "2 heridos" en la fuente puede aparecer
    // como "5 heridos" en la nota. Se comparan sumas por unidad, no literales.
    const sumar = (lista: string[]) => {
      const map = new Map<string, number>();
      for (const c of lista) {
        const m = c.match(/^(\d+)\s+(.+)$/);
        if (m) map.set(m[2].toLowerCase(), (map.get(m[2].toLowerCase()) || 0) + parseInt(m[1], 10));
      }
      return map;
    };
    const sumaFuente = sumar(entidadesFuente.cantidades);
    const sumaGenerada = sumar(entidadesGeneradas.cantidades);
    const discrepantes: string[] = [];
    for (const [unidad, totalFuente] of sumaFuente) {
      const totalGen = sumaGenerada.get(unidad) || 0;
      if (totalGen !== totalFuente) discrepantes.push(`${unidad}: fuente=${totalFuente}, nota=${totalGen}`);
    }
    if (discrepantes.length > 0) {
      issues.push({
        categoria: 'contradiccion',
        severidad: 'warning',
        mensaje: `Cantidades de la fuente no coinciden con la nota: ${discrepantes.join(', ')}`,
        corregible: false,
      });
    }
  }

  return issues;
}

export function detectChronologyIssues(textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];

  for (const pattern of CHRONOLOGY_CONTRADICTION_PATTERNS) {
    const match = pattern.exec(textoPlano);
    if (!match) continue;

    // El patrón de fechas captura días y meses.
    const dayDeath = match[1] ? parseInt(match[1], 10) : undefined;
    const monthDeath = match[2]?.toLowerCase();
    const dayTransfer = match[3] ? parseInt(match[3], 10) : undefined;
    const monthTransfer = match[4]?.toLowerCase();

    if (
      dayDeath !== undefined &&
      dayTransfer !== undefined &&
      monthDeath &&
      monthTransfer &&
      monthDeath === monthTransfer
    ) {
      if (dayTransfer > dayDeath) {
        const otraPersona = posiblePersonaDistinta(match[0]);
        issues.push({
          categoria: 'cronologia',
          severidad: otraPersona ? 'warning' : 'blocking',
          mensaje: otraPersona
            ? `Posible cronología entre personas distintas: fallecimiento el ${dayDeath} de ${monthDeath} y atención médica el ${dayTransfer} de ${monthTransfer}. Verificar que sean el mismo caso.`
            : `Cronología imposible: se reporta el fallecimiento el ${dayDeath} de ${monthDeath} y la atención médica el ${dayTransfer} de ${monthTransfer}.`,
          parrafo: parrafoDeEvidencia(textoPlano, match[0]),
          corregible: false,
        });
        break;
      }
      // Si las fechas son compatibles o el traslado es anterior, no hay contradicción.
      continue;
    }

    // Contradicción con conector temporal pero sin fechas explícitas.
    const otraPersona = posiblePersonaDistinta(match[0]);
    issues.push({
      categoria: 'cronologia',
      severidad: otraPersona ? 'warning' : 'blocking',
      mensaje: otraPersona
        ? 'Posible cronología entre personas distintas: un desenlace mortal seguido de atención médica puede referirse a otro caso. Verificar.'
        : 'Cronología incoherente: se describe un desenlace mortal y luego una acción posterior con vida.',
      parrafo: parrafoDeEvidencia(textoPlano, match[0]),
      corregible: false,
    });
    break;
  }

  return issues;
}

export function detectDuplicateParagraphs(contenidoHtml: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  const parrafos = contenidoHtml
    .split(/<\/p>|\n{2,}/i)
    .map((p) => stripHtml(p).trim())
    .filter((p) => p.length > 30);

  const vistos = new Map<string, number>();
  for (const p of parrafos) {
    const key = p.toLowerCase().slice(0, 80);
    vistos.set(key, (vistos.get(key) || 0) + 1);
  }

  const duplicados = [...vistos.entries()].filter(([, count]) => count > 1);
  if (duplicados.length > 0) {
    issues.push({
      categoria: 'coherencia',
      severidad: 'warning',
      mensaje: `Se detectaron ${duplicados.length} párrafo(s) repetidos o muy similares.`,
      corregible: true,
    });
  }

  return issues;
}

export function detectTerminologyVariants(textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];

  for (const [canonico, variantes] of Object.entries(TERMINOLOGY_VARIANTS)) {
    // Word boundaries obligatorias: con includes(), "moto" está contenido en
    // "motocicleta" → cualquier texto con la palabra canónica correcta se
    // marcaba como "varias formas" y disparaba un autofix que fabricaba la
    // concatenación "motocicletacicleta" (falso CONCAT_MOTOCICLETA).
    const encontradas = variantes.filter((v) =>
      new RegExp(`\\b${escapeRegex(v)}s?\\b`, 'i').test(textoPlano)
    );
    const unicas = new Set(encontradas);
    if (unicas.size > 1) {
      issues.push({
        categoria: 'terminologia',
        severidad: 'warning',
        mensaje: `Se usan varias formas del mismo término (debería ser "${canonico}"): ${[...unicas].join(', ')}`,
        corregible: true,
      });
    }
  }

  return issues;
}

export function detectUnsupportedClaims(textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  for (const pattern of UNSUPPORTED_CLAIM_PATTERNS) {
    const match = pattern.exec(textoPlano);
    if (match) {
      issues.push({
        categoria: 'precision',
        severidad: 'warning',
        mensaje: `Afirmación absoluta sin respaldo detectada: "${match[0]}"`,
        evidencia: match[0],
        parrafo: parrafoDeEvidencia(textoPlano, match[0]),
        corregible: true,
      });
    }
  }
  return issues;
}

export function detectFillerLanguage(textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  const lower = textoPlano.toLowerCase();
  const encontradas = FILLER_WORDS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower));
  if (encontradas.length > 0) {
    issues.push({
      categoria: 'lenguaje',
      severidad: 'info',
      mensaje: `Palabras de relleno detectadas: ${encontradas.join(', ')}`,
      corregible: true,
    });
  }
  return issues;
}

const ADJETIVOS_CONTEXTO_VALIDO: Record<string, string[]> = {
  devastador: ['terremoto', 'huracán', 'huracan', 'tornado', 'explosión', 'explosion', 'inundación', 'inundacion', 'desastre', 'sequía', 'sequia'],
  brutal: ['ataque', 'agresión', 'agresion', 'golpe', 'lesión', 'lesion', 'combate', 'pelea'],
  grave: ['accidente', 'herida', 'lesión', 'lesion', 'estado', 'condición', 'condicion', 'situación', 'situacion'],
  histórico: ['récord', 'record', 'hito', 'marca', 'primera vez', 'logro', 'conquista', 'victoria'],
  récord: ['marca', 'tiempo', 'puntaje', 'goles', 'puntos', 'victorias', 'campeonato'],
  record: ['marca', 'tiempo', 'puntaje', 'goles', 'puntos', 'victorias', 'campeonato'],
  sangriento: ['balacera', 'enfrentamiento', 'ataque', 'masacre', 'homicidio', 'tiroteo'],
  mortífero: ['accidente', 'virus', 'enfermedad', 'epidemia', 'pandemia'],
  mortifero: ['accidente', 'virus', 'enfermedad', 'epidemia', 'pandemia'],
};

export function detectSensationalism(textoPlano: string, categoria?: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  const lower = textoPlano.toLowerCase();

  // 1. Frases sensacionalistas siempre bloquean
  const frasesEncontradas = SENSATIONALIST_PHRASES.filter((p) => lower.includes(p));
  if (frasesEncontradas.length > 0) {
    issues.push({
      categoria: 'sensacionalismo',
      severidad: 'blocking',
      mensaje: `Lenguaje sensacionalista detectado: ${frasesEncontradas.join(', ')}`,
      corregible: true,
    });
  }

  // 1b. Términos de carga gráfica: observación editorial, no veto.
  // Pueden ser descriptors legítimos ("la masacre de…") — el bloqueo
  // queda reservado a los encuadres alarmistas de SENSATIONALIST_PHRASES.
  const terminosEncontrados = SENSATIONALIST_WARNING_TERMS.filter((p) => lower.includes(p));
  if (terminosEncontrados.length > 0) {
    issues.push({
      categoria: 'sensacionalismo',
      severidad: 'warning',
      mensaje: `Términos de carga gráfica que conviene revisar en contexto: ${terminosEncontrados.join(', ')}`,
      evidencia: terminosEncontrados.join(', '),
      corregible: true,
    });
  }

  // 2. Adjetivos: solo warning si NO están en contexto válido
  const perfil = categoria ? getPerfilEditorial(categoria) : null;
  const palabrasProhibidas = perfil?.palabrasProhibidas || FILLER_WORDS;
  for (const palabra of palabrasProhibidas) {
    const regex = new RegExp(`\\b${palabra}\\b`, 'i');
    if (!regex.test(lower)) continue;
    const contextosValidos = ADJETIVOS_CONTEXTO_VALIDO[palabra.toLowerCase()];
    if (contextosValidos) {
      const tieneContextoValido = contextosValidos.some((ctx) => lower.includes(ctx));
      if (tieneContextoValido) continue;
    }
    issues.push({
      categoria: 'sensacionalismo',
      severidad: 'warning',
      mensaje: `Adjetivo innecesario fuera de contexto: "${palabra}"`,
      evidencia: palabra,
      corregible: true,
    });
  }

  return issues;
}

export function detectServiceValue(categoria: string, textoPlano: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  const lower = textoPlano.toLowerCase();
  const perfil = getPerfilEditorial(categoria, textoPlano);

  const cumple = perfil.servicio.length > 0 && perfil.servicio.some((r) => r.test(lower));
  if (!cumple) {
    issues.push({
      categoria: 'servicio',
      severidad: 'warning',
      mensaje: perfil.mensajeServicioFaltante,
      corregible: false,
    });
  }
  return issues;
}

export function detectDifferentialValue(porQueLeerAqui?: string): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  if (!porQueLeerAqui || porQueLeerAqui.trim().length < 10) {
    issues.push({
      categoria: 'valor_diferencial',
      severidad: 'warning',
      mensaje: '¿Por qué alguien leería esta nota en Nicaragua Informate y no en TN8? — sin respuesta.',
      corregible: false,
    });
  }
  return issues;
}

const ESTRUCTURAS_RIESGO = new Set([
  'accidente',
  'accidentes',
  'muere',
  'mueren',
  'hallan',
  'halla',
  'capturan',
  'captura',
  'inauguran',
  'inaugura',
  'encuentran',
  'encuentra',
  'detienen',
  'detiene',
  'aprehenden',
  'aprehende',
  'fallece',
  'fallecen',
]);

function primeraPalabraEstructura(titulo: string): string {
  const limpio = titulo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[^a-záéíóúñ]+/, '');
  const match = limpio.match(/^[a-záéíóúñ]+/i);
  return match ? match[0].toLowerCase() : '';
}

export function detectTitleRepetition(
  titulo: string,
  categoria: string,
  titulosPrevios: string[] = []
): QualityGateIssue[] {
  const issues: QualityGateIssue[] = [];
  if (!titulosPrevios || titulosPrevios.length === 0) return issues;

  const inicio = primeraPalabraEstructura(titulo);
  if (!inicio) return issues;

  const inicios = titulosPrevios.map(primeraPalabraEstructura).filter(Boolean);
  const frecuencia = new Map<string, number>();
  for (const p of inicios) {
    frecuencia.set(p, (frecuencia.get(p) || 0) + 1);
  }

  const cuenta = frecuencia.get(inicio) || 0;

  if (ESTRUCTURAS_RIESGO.has(inicio) && cuenta > 0) {
    issues.push({
      categoria: 'originalidad',
      severidad: 'warning',
      mensaje: `El título comienza con "${inicio}" (${cuenta} vez/veces en las últimas ${inicios.length} notas de ${categoria}). Esa estructura cansa la identidad editorial; variar el enfoque.`,
      evidencia: inicio,
      corregible: false,
    });
  } else if (cuenta >= 4) {
    issues.push({
      categoria: 'originalidad',
      severidad: 'warning',
      mensaje: `El título repite el inicio "${inicio}" (${cuenta} veces en las últimas ${inicios.length} notas de ${categoria}). Considerá un ángulo distinto.`,
      evidencia: inicio,
      corregible: false,
    });
  }

  return issues;
}
