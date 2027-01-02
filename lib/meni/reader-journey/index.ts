/**
 * Reader Journey Engine
 * =====================
 * MENI v7: El sello de Nicaragua Informate — "aquí sí explican la noticia".
 *
 * No es lo mismo informar que enseñar.
 *
 * El engine mapea 4 estados del lector:
 * 1. ¿Qué sabe? — conocimiento previo asumido del lector nicaragüense promedio
 * 2. ¿Qué necesita saber? — brechas de conocimiento para entender el hecho
 * 3. ¿Qué entenderá? — lo que el artículo debe lograr que comprenda
 * 4. ¿Qué recordará? — el takeaway que se queda después de leer
 *
 * Esto transforma el artículo de "relato de hechos" a "experiencia de aprendizaje".
 */

import type { ReaderJourneyInput, ReaderJourneyResult } from './types';
import { classifySports, isIndividualSport, type SportsClassification } from '../sports-classifier';
import { htmlToPlainText } from '@/lib/utils/html-text';

const stripHtml = htmlToPlainText;

type TipoHecho = 'operativo' | 'accidente' | 'homicidio' | 'incendio' | 'salud' | 'economia' | 'politica' | 'internacional' | 'deporte' | 'desastre' | 'educacion' | 'comercial' | 'general';

function detectarTipo(texto: string): TipoHecho {
  const t = texto.toLowerCase();
  if (/coca[ií]na|droga|narcot|decomiso|kilos?.*(ocup|decom|incaut)/i.test(t)) return 'operativo';
  if (/accidente|choque|colisi[oó]n|volcadura|atropello/i.test(t)) return 'accidente';
  if (/homicidio|asesinato|muerte violenta|balacera/i.test(t)) return 'homicidio';
  if (/incendio|fuego|siniestro/i.test(t)) return 'incendio';
  if (/dengue|malaria|covid|salud|epidemia|brote|intoxicaci[oó]n/i.test(t)) return 'salud';
  if (/precio|inflaci[oó]n|salario|econom[ií]a|d[oó]lar/i.test(t)) return 'economia';
  if (/pol[ií]tica|gobierno|asamblea|reforma|decreto/i.test(t)) return 'politica';
  if (/(?:^|\W)(?:internacional|onu|russia|china|mundo|exterior|estados\s+unidos)(?=$|\W)|\bue\b|(?:^|\W)am[eé]rica(?=$|\W)/i.test(t)) return 'internacional';
  if (/\b(deporte|f[uú]tbol|b[eé]isbol|campeonato)\b/i.test(t)) return 'deporte';
  if (/\b(inundaci[oó]n|deslave|tormenta|terremoto|hurac[aá]n)\b/i.test(t)) return 'desastre';
  if (/\b(educaci[oó]n|colegio|universidad)\b/i.test(t)) return 'educacion';
  if (/\b(apertura|sucursal|franquicia|restaurante|comida rápida|marca|cadena|inaugura)\b/i.test(t)) return 'comercial';
  return 'general';
}

const JOURNEYS: Record<TipoHecho, {
  queSabe: string[];
  queNecesitaSaber: string[];
  queEntendera: string[];
  queRecordara: string[];
  objetivoPedagogico: string;
}> = {
  operativo: {
    queSabe: [
      'Nicaragua es país de tránsito de drogas en Centroamérica',
      'La Policía Nacional realiza operativos antidrogas',
    ],
    queNecesitaSaber: [
      'Qué cantidad fue decomisada y qué representa',
      'Dónde y cómo ocurrió el operativo',
      'Si hay detenidos y su situación legal',
      'Cómo se compara con decomisos anteriores',
      'Por qué este operativo importa para la seguridad',
    ],
    queEntendera: [
      'La magnitud del decomiso en contexto nacional',
      'El rol de Nicaragua en la ruta del narcotráfico',
      'El proceso legal que sigue a un decomiso',
      'El impacto en la seguridad ciudadana',
    ],
    queRecordara: [
      'La cantidad específica decomisada',
      'Que Nicaragua es ruta de tránsito de drogas',
      'Que el decomiso refleja actividad del narcotráfico, no solo éxito policial',
    ],
    objetivoPedagogico: 'Que el lector entienda qué representa el decomiso en el contexto del narcotráfico regional, no que celebre un "golpe" policial.',
  },
  accidente: {
    queSabe: [
      'Los accidentes de tránsito son frecuentes en Nicaragua',
      'Las carreteras nicaragüenses tienen puntos peligrosos',
    ],
    queNecesitaSaber: [
      'Qué ocurrió exactamente y dónde',
      'Estado de las víctimas',
      'Causas probables del accidente',
      'Antecedentes de accidentes en ese punto',
      'Qué dice la Ley 431 sobre seguridad vial',
    ],
    queEntendera: [
      'Por qué ese punto de la vía es peligroso',
      'Qué factores contribuyen a los accidentes en Nicaragua',
      'Cómo prevenir accidentes similares',
    ],
    queRecordara: [
      'El lugar del accidente como punto peligroso',
      'Las causas más comunes de accidentes',
      'Medidas de prevención vial',
    ],
    objetivoPedagogico: 'Que el lector aprenda sobre seguridad vial y prevención, no solo que se entere del accidente.',
  },
  homicidio: {
    queSabe: [
      'Existe violencia en ciertas zonas del país',
      'La Policía investiga los homicidios',
    ],
    queNecesitaSaber: [
      'Qué ocurrió, sin detalles morbosos',
      'Si hay detenidos o investigación abierta',
      'Contexto de seguridad en la zona',
      'Qué protections legales existen para víctimas',
    ],
    queEntendera: [
      'El contexto de seguridad sin alarma innecesaria',
      'El proceso de investigación penal',
      'El impacto en la comunidad',
    ],
    queRecordara: [
      'El hecho sin morbo',
      'El estado de la investigación',
      'El contexto de seguridad de la zona',
    ],
    objetivoPedagogico: 'Que el lector entienda el hecho en contexto, sin alarmarse ni consumir morbo.',
  },
  incendio: {
    queSabe: [
      'Los incendios pueden ocurrir por diversas causas',
      'Los bomberos responden a emergencias',
    ],
    queNecesitaSaber: [
      'Qué ardió y dónde',
      'Si hay víctimas o pérdidas',
      'Cómo fue controlado',
      'Cómo prevenir este tipo de siniestros',
    ],
    queEntendera: [
      'Las causas más comunes de incendios',
      'Cómo funciona la respuesta de emergencia',
      'Medidas de prevención',
    ],
    queRecordara: [
      'El hecho principal',
      'Medidas de prevención de incendios',
      'Qué hacer en caso de emergencia similar',
    ],
    objetivoPedagogico: 'Que el lector aprenda prevención y respuesta ante incendios.',
  },
  salud: {
    queSabe: [
      'Las enfermedades son parte de la vida cotidiana',
      'MINSA es la autoridad de salud',
    ],
    queNecesitaSaber: [
      'Qué enfermedad o problema es',
      'Cuántos casos hay y dónde',
      'Cómo se transmite',
      'Cuáles son los síntomas',
      'Cómo prevenir',
      'Dónde atenderse',
    ],
    queEntendera: [
      'Cómo se transmite la enfermedad',
      'Cómo protegerse y a su familia',
      'El contexto epidemiológico nacional',
    ],
    queRecordara: [
      'Cómo prevenir la enfermedad',
      'Dónde acudir si tiene síntomas',
      'Los síntomas principales',
    ],
    objetivoPedagogico: 'Que el lector aprenda a protegerse, no que se alarme.',
  },
  economia: {
    queSabe: [
      'Los precios de productos cambian',
      'El dólar y el córdoba son las monedas principales',
    ],
    queNecesitaSaber: [
      'Qué cambió y cuánto',
      'Por qué cambió',
      'Cómo afecta su presupuesto familiar',
      'Qué productos se ven afectados',
      'Contexto económico nacional',
    ],
    queEntendera: [
      'El impacto real en su bolsillo',
      'Los factores que influyen en precios',
      'El contexto económico del país',
    ],
    queRecordara: [
      'El cambio específico que le afecta',
      'Cómo ajustar su presupuesto',
      'El contexto económico',
    ],
    objetivoPedagogico: 'Que el lector entienda cómo el cambio económico le afecta directamente.',
  },
  politica: {
    queSabe: [
      'El gobierno toma decisiones que afectan al país',
      'La Asamblea Nacional aprueba leyes',
    ],
    queNecesitaSaber: [
      'Qué decisión se tomó',
      'Quién la tomó y por qué',
      'Cómo le afecta directamente',
      'Desde cuándo aplica',
      'Qué cambia con esta decisión',
    ],
    queEntendera: [
      'El impacto concreto en su vida',
      'El marco legal o institucional',
      'El contexto político',
    ],
    queRecordara: [
      'La decisión y su impacto directo',
      'Desde cuándo aplica',
      'Qué cambia para él',
    ],
    objetivoPedagogico: 'Que el lector entienda cómo la decisión política le afecta, sin tomar partido.',
  },
  internacional: {
    queSabe: [
      'Hay eventos en otros países que pueden afectar a Nicaragua',
      'Nicaragua tiene relaciones con otros países',
    ],
    queNecesitaSaber: [
      'Qué ocurrió en el exterior',
      'Por qué importa para Nicaragua',
      'Si hay nicaragüenses afectados',
      'Contexto internacional necesario',
    ],
    queEntendera: [
      'La conexión entre el hecho internacional y Nicaragua',
      'El contexto internacional',
      'Posibles efectos indirectos',
    ],
    queRecordara: [
      'El hecho internacional principal',
      'Su conexión con Nicaragua',
      'Por qué le importa',
    ],
    objetivoPedagogico: 'Que el lector entienda por qué un hecho internacional le afecta o le interesa.',
  },
  deporte: {
    queSabe: [
      'Nicaragua tiene equipos y selecciones en various deportes',
      'El béisbol y el fútbol son los deportes más seguidos',
    ],
    queNecesitaSaber: [
      'El resultado',
      'Quiénes jugaron',
      'Qué significa para el equipo o selección',
      'Contexto del torneo',
    ],
    queEntendera: [
      'El contexto deportivo del resultado',
      'La posición del equipo',
      'Qué viene para el equipo',
    ],
    queRecordara: [
      'El resultado',
      'La figura del partido',
      'Qué viene para el equipo',
    ],
    objetivoPedagogico: 'Que el lector entienda el contexto deportivo, no solo el resultado.',
  },
  desastre: {
    queSabe: [
      'Nicaragua es vulnerable a desastres naturales',
      'SINAPRED coordina la respuesta a emergencias',
    ],
    queNecesitaSaber: [
      'Qué ocurrió y qué zonas afectó',
      'Cuántas personas/familias afectadas',
      'Qué deben hacer los habitantes',
      'Dónde están los albergues o puntos de evacuación',
      'Qué dijeron las autoridades',
    ],
    queEntendera: [
      'La vulnerabilidad de Nicaragua a desastres',
      'Qué medidas tomar para protegerse',
      'El rol de SINAPRED y autoridades',
    ],
    queRecordara: [
      'Qué hacer en caso de desastre',
      'Dónde están los puntos de evacuación',
      'La vulnerabilidad de Nicaragua',
    ],
    objetivoPedagogico: 'Que el lector aprenda a protegerse ante desastres naturales.',
  },
  educacion: {
    queSabe: [
      'La educación es un tema importante para las familias',
      'MINED es la autoridad educativa',
    ],
    queNecesitaSaber: [
      'Qué ocurrió en educación',
      'A quiénes afecta',
      'Desde cuándo aplica',
      'Qué dijo MINED',
    ],
    queEntendera: [
      'El impacto en estudiantes y familias',
      'El contexto del sistema educativo',
    ],
    queRecordara: [
      'El cambio educativo',
      'Cómo afecta a su familia',
    ],
    objetivoPedagogico: 'Que el lector entienda el impacto educativo en la comunidad escolar.',
  },
  comercial: {
    queSabe: [
      'Las marcas internacionales abren sucursales en Nicaragua con regularidad',
      'Los consumidores buscan opciones, precios y ubicaciones',
    ],
    queNecesitaSaber: [
      'Qué ocurrió: apertura o cambio comercial',
      'Dónde y cuándo ocurrió',
      'Qué ofrece o qué cambia para el consumidor',
      'Qué sigue: próximas aperturas o expansiones',
      'Contexto de la marca en Nicaragua',
    ],
    queEntendera: [
      'Qué ofrece el nuevo punto comercial',
      'Cómo se inserta en la expansión de la marca',
      'Qué opciones tiene el consumidor',
    ],
    queRecordara: [
      'La nueva ubicación y próxima apertura',
      'Qué ofrece la marca en Nicaragua',
    ],
    objetivoPedagogico: 'Que el lector conozca qué ofrece, dónde y qué sigue, sin exigirle datos económicos que no están en la nota.',
  },
  general: {
    queSabe: [
      'El lector conoce su entorno cotidiano',
    ],
    queNecesitaSaber: [
      'Qué ocurrió',
      'Por qué es importante',
      'Qué contexto necesita',
      'Cómo le afecta',
    ],
    queEntendera: [
      'El hecho y su contexto',
      'El impacto para el lector',
    ],
    queRecordara: [
      'El hecho principal',
      'Por qué importa',
    ],
    objetivoPedagogico: 'Que el lector entienda el hecho y por qué le importa.',
  },
};

/**
 * JOURNEY DEPORTE adaptado por clasificación.
 * La plantilla base era de fútbol: exigía 'El resultado' y 'Quiénes jugaron'
 * a cualquier disciplina y en cualquier etapa. Ahora la brecha depende de
 * disciplina (protagonista) y etapa (una previa no puede tener resultado).
 */
function journeyDeporte(clas: SportsClassification): (typeof JOURNEYS)['deporte'] {
  const individual = isIndividualSport(clas.disciplina);
  const protagonista = individual ? 'el atleta o los pilotos/participantes' : 'los equipos o participantes';
  const esPrevia = clas.etapa === 'previa' || clas.etapa === 'en_desarrollo' || clas.etapa === 'general';

  const queNecesitaSaber = esPrevia
    ? [
        'Cuándo y dónde es el evento',
        'Qué está en disputa',
        'Quiénes participan: ' + protagonista,
        'Contexto del campeonato, torneo o competencia',
        'Antecedentes disponibles',
      ]
    : [
        'El resultado o desenlace',
        'Quiénes participaron: ' + protagonista,
        'Qué significa el resultado',
        'Contexto del campeonato, torneo o competencia',
        'Qué sigue: próxima fecha o compromiso',
      ];

  return {
    queSabe: [
      'Nicaragua tiene atletas y equipos en varias disciplinas',
      'Los campeonatos tienen fechas, categorías o jornadas',
    ],
    queNecesitaSaber,
    queEntendera: esPrevia
      ? [
          'Qué se disputa y por qué importa',
          'Quiénes participan y en qué condiciones',
          'Cómo se inserta el evento en el campeonato o calendario',
        ]
      : [
          'El contexto deportivo del resultado',
          'La posición o situación de los protagonistas',
          'Qué viene para la competencia',
        ],
    queRecordara: esPrevia
      ? [
          'Cuándo y dónde es el evento',
          'Qué está en disputa',
        ]
      : [
          'El resultado o desenlace',
          'La figura o protagonista destacado',
          'Qué viene para la competencia',
        ],
    objetivoPedagogico: 'Que el lector entienda el contexto deportivo del evento, no solo el resultado.',
  };
}
function computeScore(queSabe: string[], queNecesitaSaber: string[], queEntendera: string[], queRecordara: string[]): number {
  let score = 40;
  if (queSabe.length >= 2) score += 10;
  if (queNecesitaSaber.length >= 4) score += 20;
  if (queEntendera.length >= 3) score += 15;
  if (queRecordara.length >= 2) score += 15;
  return Math.min(score, 100);
}

export function runReaderJourney(input: ReaderJourneyInput): ReaderJourneyResult {
  const textoPlano = stripHtml(`${input.titulo} ${input.contenido}`);
  const tipo = detectarTipo(textoPlano);
  const journey = tipo === 'deporte'
    ? journeyDeporte(classifySports(input.titulo || '', input.contenido || ''))
    : JOURNEYS[tipo];

  const queSabe = journey.queSabe;
  const queNecesitaSaber = journey.queNecesitaSaber;
  const queEntendera = journey.queEntendera;
  const queRecordara = journey.queRecordara;

  // Filtrar la brecha contra lo que el artículo realmente cubre: si el tema ya
  // aparece en el texto o en un H2 (las guías NI usan H2-pregunta), no es brecha.
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const textoNorm = norm(textoPlano);
  const h2s = Array.from((input.contenido || '').matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi))
    .map(m => norm(stripHtml(m[1])));
  const cubiertoPorArticulo = (item: string): boolean => {
    const palabras = norm(item).replace(/[¿?]/g, '').split(/\s+/).filter(w => w.length > 4);
    if (palabras.length === 0) return false;
    const enTexto = palabras.filter(w => textoNorm.includes(w)).length;
    const enH2 = palabras.filter(w => h2s.some(h => h.includes(w))).length;
    return (enTexto + enH2) >= Math.ceil(palabras.length * 0.3);
  };

  // Brecha "contexto nacional": los items piden literalmente la palabra
  // 'nacional'/'Nicaragua', pero un artículo puede cumplirla semánticamente
  // mencionando la población nicaragüense, Managua, departamentos o el
  // territorio — sin usar la palabra 'nacional'. Antes bastaba una sola
  // mención de 'Nicaragua' para quedar cubierto por el filtro léxico, y
  // a la inversa el filtro léxico exigía las palabras exactas del item y
  // marcaba brecha aunque el artículo SÍ explicara la aplicación local
  // (caso real: artículo de caminar/7.000 pasos con población adulta de
  // Nicaragua y departamentos). Se exige un ancla nacional FUERTE para no
  // dar por cubierta una conexión meramente nominal.
  const ANCLAS_NACIONALES = [
    'nicaraguense', 'poblacion nicaraguense', 'territorio nacional',
    'nivel nacional', 'en todo el pais', 'poblacion del pais',
    'poblacion de nicaragua', 'managua', 'departamento',
  ];
  const itemPideContextoNacional = (item: string): boolean => {
    const n = norm(item);
    return /\b(?:nacional|nicaragua)\b/.test(n) || /\ben\s+(?:el\s+)?pais\b/.test(n) || /\bdepartamentos?\b/.test(n);
  };
  const cubiertoPorContextoNacional = (item: string): boolean =>
    itemPideContextoNacional(item) && ANCLAS_NACIONALES.some((a) => textoNorm.includes(a));

  const brechaDeConocimiento = queNecesitaSaber.filter(
    (n) => !queSabe.some((s) => n.toLowerCase().includes(s.toLowerCase().split(' ')[0]))
      && !cubiertoPorArticulo(n)
      && !cubiertoPorContextoNacional(n),
  );

  const score = computeScore(queSabe, queNecesitaSaber, queEntendera, queRecordara);

  return {
    queSabe,
    queNecesitaSaber,
    queEntendera,
    queRecordara,
    brechaDeConocimiento,
    objetivoPedagogico: journey.objetivoPedagogico,
    score,
  };
}
