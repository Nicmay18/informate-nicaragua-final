/**
 * MENI — Validación estructural del HTML del artículo.
 * ================================================
 * Comprueba la ESTRUCTURA del markup antes del render (sanitización,
 * anidamiento, primer bloque). Es deliberadamente independiente de la
 * comprobación VISUAL: el drop cap se aplica por CSS `::first-letter`
 * sobre `.article-body > p:first-of-type`, y este módulo solo verifica
 * la precondición estructural (que exista un <p> con texto como primer
 * bloque del cuerpo). Que la capital realmente se dibuje es
 * responsabilidad del CSS/navegador — no se puede evaluar en servidor.
 */

export interface HtmlStructureIssue {
  codigo:
    | 'P_ANIDADO'
    | 'P_VACIO'
    | 'PRIMER_BLOQUE_NO_PARRAFO'
    | 'TAGS_DESBALANCEADOS';
  severidad: 'info' | 'warning';
  mensaje: string;
}

const TAGS_PARA = /<p\b[^>]*>/gi;
const TAGS_CIERRE_P = /<\/p\s*>/gi;

/** Primer elemento de bloque del cuerpo (en orden de aparición). */
function primerBloque(html: string): string | null {
  const m = html.match(/<(p|h[1-6]|blockquote|ul|ol|figure|table|nav|aside|div|section|pre|hr)\b/i);
  return m ? m[1].toLowerCase() : null;
}

export function validateArticleStructure(contenidoHtml: string): HtmlStructureIssue[] {
  const issues: HtmlStructureIssue[] = [];
  if (!contenidoHtml || !contenidoHtml.trim()) return issues;

  // 1. <p> anidados o <p> vacío antes de bloque — el navegador los
  //    autocorrige dejando <p> vacíos que rompen ::first-letter y suman
  //    margen. El sanitizador de render ya los repara; aquí queda
  //    registrado como observación estructural (trazabilidad).
  const pAnidados = /<p\b[^>]*>\s*<p\b/i.test(contenidoHtml);
  const pAntesDeBloque = /<p\b[^>]*>\s*<(?:h[1-6]|ul|ol|blockquote|figure|table|nav|aside|div|section|pre|hr)\b/i.test(contenidoHtml);
  if (pAnidados || pAntesDeBloque) {
    issues.push({
      codigo: 'P_ANIDADO',
      severidad: 'info',
      mensaje: 'Párrafos mal anidados (<p><p> o <p> antes de bloque) — reparados por el sanitizador en render; verificaron el espaciado visual.',
    });
  }

  // 2. Párrafos vacíos en el HTML fuente.
  const parrafosVacios = (contenidoHtml.match(/<p\b[^>]*>(?:\s|&nbsp;|&#160;)*<\/p>/gi) || []).length;
  if (parrafosVacios > 0) {
    issues.push({
      codigo: 'P_VACIO',
      severidad: 'info',
      mensaje: `${parrafosVacios} párrafo(s) vacío(s) en el HTML fuente — eliminados en render; pueden indicar secciones incompletas.`,
    });
  }

  // 3. Precondición del drop cap: el primer bloque del cuerpo debe ser
  //    un <p> con texto. Si el artículo abre con blockquote/ul/h2, la
  //    letra capital CSS no tendrá dónde aplicarse.
  const primer = primerBloque(contenidoHtml);
  if (primer && primer !== 'p') {
    issues.push({
      codigo: 'PRIMER_BLOQUE_NO_PARRAFO',
      severidad: 'info',
      mensaje: `El cuerpo abre con <${primer}> en lugar de <p>: la letra capital (::first-letter) se aplicará al primer párrafo disponible, no al inicio visual.`,
    });
  } else if (primer === 'p') {
    const primerP = contenidoHtml.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    const textoP = (primerP?.[1] || '').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/gi, ' ').trim();
    if (textoP.length === 0) {
      issues.push({
        codigo: 'PRIMER_BLOQUE_NO_PARRAFO',
        severidad: 'warning',
        mensaje: 'El primer <p> del cuerpo está vacío: la letra capital no podrá renderizarse hasta que haya texto real.',
      });
    }
  }

  // 4. Desbalance de etiquetas <p> (aperturas vs cierres) — señal de
  //    HTML truncado por el pipeline. No bloquea: el sanitizador cierra.
  const aperturas = (contenidoHtml.match(TAGS_PARA) || []).length;
  const cierres = (contenidoHtml.match(TAGS_CIERRE_P) || []).length;
  if (Math.abs(aperturas - cierres) > aperturas * 0.2 + 2) {
    issues.push({
      codigo: 'TAGS_DESBALANCEADOS',
      severidad: 'warning',
      mensaje: `Desbalance de etiquetas <p>: ${aperturas} aperturas vs ${cierres} cierres — posible truncamiento del contenido.`,
    });
  }

  return issues;
}
