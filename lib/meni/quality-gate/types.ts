/**
 * MENI Quality Gate — Tipos
 * =========================
 * Único punto donde vive la validación editorial estructural.
 * Se ejecuta ANTES del LLM (sobre la fuente) y DESPUÉS del LLM (sobre el
 * artículo redactado), comparando ambos estados para detectar contradicciones,
 * duplicados, sensacionalismo, falta de servicio y bajo valor diferencial.
 */

export interface EntityMap {
  edades: string[];
  fechas: string[];
  horas: string[];
  cantidades: string[];
  nombres: string[];
  instituciones: string[];
  lugares: string[];
}

export type QualityGateStage = 'PRE_LLM' | 'POST_LLM';

export type QualityGateSeverity = 'info' | 'warning' | 'blocking';

export interface QualityGateIssue {
  categoria:
    | 'contradiccion'
    | 'cronologia'
    | 'coherencia'
    | 'terminologia'
    | 'precision'
    | 'lenguaje'
    | 'sensacionalismo'
    | 'servicio'
    | 'valor_diferencial'
    | 'explicacion'
    | 'originalidad'
    | 'defecto_mecanico'
    | 'estructura_html';
  severidad: QualityGateSeverity;
  mensaje: string;
  evidencia?: string;
  /** Índice 1-based del párrafo donde se localiza la evidencia.
   *  Solo se informa cuando la observación es localizable; las carencias
   *  de documento completo (servicio, contexto) NO llevan párrafo — así
   *  ningún módulo puede atribuirlas incorrectamente a un solo bloque. */
  parrafo?: number;
  corregible: boolean;
  /** Clave estable de la observación (regla + evidencia normalizada).
   *  Permite comparar evaluaciones sucesivas del mismo artículo:
   *  una observación presente en la evaluación anterior y ausente ahora
   *  está RESUELTA; presente en ambas es PERSISTENTE. */
  issueKey?: string;
  /** Estado respecto a la evaluación anterior del mismo contenido.
   *  Solo se informa cuando existe historial comparable (mismo articleHash). */
  estado?: 'NUEVA' | 'PERSISTENTE' | 'RESUELTA';
}

export interface QualityGateCorrection {
  categoria: QualityGateIssue['categoria'];
  descripcion: string;
  antes?: string;
  despues?: string;
}

export interface ExplanationIndex {
  porcentajeTranscripcion: number;
  porcentajeContexto: number;
  porcentajeExplicacion: number;
  porcentajeServicio: number;
}

export interface ParagraphTranscriptionEntry {
  indice: number;
  extracto: string;
  similitud: number;
  veredicto: 'OK' | 'REVISAR' | 'REESCRIBIR';
}

export interface TranscriptionReportResult {
  parrafos: ParagraphTranscriptionEntry[];
  parrafosParaReescribir: number;
  similitudPromedio: number;
  similitudMaxima: number;
}

export interface QualityGateResult {
  stage: QualityGateStage;
  entidades: EntityMap;
  issues: QualityGateIssue[];
  corregidos: QualityGateCorrection[];
  bloqueado: boolean;
  motivosBloqueo: string[];
  explanationIndex: ExplanationIndex;
  originalidadPorcentaje: number;
  ctrEstimadoFacebook: number;
  discoverListo: boolean;
  editorScore: number;
  textoCorregido: string;
  transcriptionReport?: TranscriptionReportResult;
  /** Códigos de defectos mecánicos que NO existían en el texto original y
   *  aparecieron SOLO tras el autofix — firma de un defecto auto-inducido
   *  (caso CONCAT_MOTOCICLETA). El gate sigue bloqueando; este campo solo
   *  registra la proveniencia para la memoria de falsos positivos. */
  selfInducedDefects?: string[];
  timestamp: string;
}

export interface QualityGateInput {
  titulo: string;
  contenido: string;
  categoria: string;
  /** Perfil semántico detectado por MENI. Si se provee, se usa en lugar de categoria para reglas de perfil. */
  perfil?: string;
  departamento?: string;
  fuenteOriginal?: string;
  entidadesPrevias?: EntityMap;
  titulosPrevios?: string[]; // últimos títulos de la misma categoría (idealmente 30) para detectar estructuras repetidas
  stage: QualityGateStage;
  /** Source of truth from Editorial Brain; when present, Quality Gate will not
   *  recompute originality/service/score and will use these values instead. */
  sourceOfTruth?: {
    score: number;
    originalidad: number;
    servicio: number;
    bloqueado: boolean;
    /** Valores contexto/explicación/servicio aprobados por Editorial Brain.
     *  Quality Gate conserva porcentajeTranscripción propio y sólo anula
     *  los tres ejes visibles que generan la contradicción. */
    explanationIndex?: Pick<ExplanationIndex, 'porcentajeContexto' | 'porcentajeExplicacion' | 'porcentajeServicio'>;
  };
}
