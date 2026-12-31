import { escapeJsonLd } from './jsonld';

/** Patrones que stripAICitationMarkers realmente elimina como artefactos IA. */
const AI_MARKER_RES = [
  /:contentReference\[[^\]]*\]\{[^}]*\}/,
  /:contentReference\[[^\]]*\]/,
  /\[\s*oaicite:\d+\s*\]/,
  /\boaici?te:\d+/i,
  /\b:?contentReference\b/i,
];

/**
 * ¿El texto contiene marcadores de cita IA reales?
 * Importante: NO confundir con "el string cambió tras el strip" — el strip
 * también colapsa whitespace, así que comparar strings dispara la flag en
 * cualquier pegado con `\n\n` o dobles espacios (falso positivo universal).
 */
export function hasAICitationMarkers(content: string | undefined | null): boolean {
  const s = String(content || '');
  return AI_MARKER_RES.some((re) => re.test(s));
}

/**
 * Elimina marcadores de citas generados por IA que pudieron quedar en el cuerpo.
 * Patrones: :contentReference[oaicite:N]{index=N} y variantes.
 */
export function stripAICitationMarkers(content: string | undefined | null): string {
  if (!content) return '';
  return String(content)
    .replace(/:contentReference\[[^\]]*\]\{[^}]*\}/g, '')
    .replace(/:contentReference\[[^\]]*\]/g, '')
    .replace(/\[\s*oaicite:\d+\s*\]/g, '')
    .replace(/\boaici?te:\d+\b/gi, '')
    .replace(/\bcontentReference\b/gi, '')
    .replace(/:contentReference\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Limpieza canónica del cuerpo de un artículo: elimina marcadores técnicos
 * y normaliza espacios. Se aplica en la capa de datos para que todo
 * render/consulta vea el contenido limpio.
 */
export function cleanArticleBody(content: string | undefined | null): string {
  const marcadores = stripAICitationMarkers(content);
  if (!marcadores) return marcadores;
  return marcadores
    // entidades de espacio → espacio real (permite normalizar " ,&nbsp;," etc.)
    .replace(/&nbsp;|&#160;|&#x[aA]0;|&#8201;|&#8239;|&#8199;|&#x202[fF];|&#x2009;/gi, ' ')
    // "neurológicas ," → "neurológicas," — cualquier espacio unicode antes de
    // puntuación tras palabra/tag ([^\S\n] cubre nbsp, thin, narrow nbsp…)
    .replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ0-9>"”»])[^\S\n]+([,.;:!?])/g, '$1$2')
    // doble espacio horizontal → simple (no toca saltos de línea)
    .replace(/[^\S\n]{2,}/g, ' ')
    // espacio interior de comillas latinas: « texto » / “ texto ”
    .replace(/([“«])\s+/g, '$1')
    .replace(/\s+([”»])/g, '$1');
}

// Server-safe HTML sanitizer. Replaces isomorphic-dompurify because it tries
// to read browser/default-stylesheet.css via jsdom at runtime, which fails in
// Vercel's serverless environment with ENOENT.

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li', 'a', 'blockquote', 'figure', 'figcaption', 'aside',
  'img', 'span', 'div', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
  'video', 'audio', 'source', 'iframe',
]);

const SELF_CLOSING = new Set(['br', 'img', 'source', 'iframe']);

const ALLOWED_ATTR = new Set([
  'src', 'href', 'alt', 'title', 'class', 'target', 'rel',
  'width', 'height', 'loading', 'srcset', 'sizes',
  'controls', 'preload', 'autoplay', 'muted', 'loop', 'playsinline', 'poster',
  'frameborder', 'allow', 'allowfullscreen', 'scrolling',
]);

const FORBID_ATTR = new Set(['style']);

const ALLOWED_IFRAME_HOSTS = [
  'youtube.com',
  'youtube-nocookie.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'instagram.com',
  'spotify.com',
];

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:amp|lt|gt|quot|#39|nbsp|#[0-9]+|#x[0-9a-fA-F]+);/g, (entity) => {
    let decoded: string = entity;
    if (entity in HTML_ENTITY_MAP) decoded = HTML_ENTITY_MAP[entity];
    else {
      const numMatch = entity.match(/^&#(\d+);$/);
      if (numMatch) decoded = String.fromCharCode(parseInt(numMatch[1], 10));
      const hexMatch = entity.match(/^#x([0-9a-fA-F]+);$/);
      if (hexMatch) decoded = String.fromCharCode(parseInt(hexMatch[1], 16));
    }
    // Seguridad: NUNCA reintroducir `<`/`>` literales en nodos de texto —
    // el output se inserta como HTML y un `<` decodificado se convierte en
    // markup inyectado (causa de corrupciones tipo `<li>slug">`).
    if (decoded === '<' || decoded === '>') return entity;
    return decoded;
  });
}

function encodeHtmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedUrl(value: string): boolean {
  // Los navegadores ignoran whitespace ASCII y caracteres de control dentro
  // del esquema ("java\tscript:", "java\nscript:" ejecutan). Se eliminan
  // antes de comparar, y se decodifica %XX una vez para cubrir "javascript%3a"
  // y "%6aavascript:".
  let v = value.replace(/[\x00-\x20\x7f]+/g, '');
  try {
    v = decodeURIComponent(v);
  } catch {
    // secuencia % inválida: comparar con el valor ya normalizado
  }
  v = v.replace(/[\x00-\x20\x7f]+/g, '').toLowerCase();
  return !v.startsWith('javascript:') && !v.startsWith('data:') && !v.startsWith('vbscript:');
}

function isAllowedIframeUrl(url: string): boolean {
  try {
    const normalized = /^\/\//.test(url) ? `https:${url}` : /^\w+:\/\//.test(url) ? url : `https://${url}`;
    const { hostname } = new URL(normalized);
    const clean = hostname.replace(/^www\./, '').toLowerCase();
    return ALLOWED_IFRAME_HOSTS.some(h => clean === h || clean.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function parseAttrs(attrString: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const regex = /([a-zA-Z][a-zA-Z0-9\-:]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(attrString)) !== null) {
    const name = m[1].toLowerCase().trim();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    attrs.set(name, value);
  }
  return attrs;
}

function buildAttrs(tag: string, attrs: Map<string, string>): string {
  const parts: string[] = [];
  const href = attrs.get('href');

  for (const [name, value] of attrs) {
    if (FORBID_ATTR.has(name)) continue;
    if (!ALLOWED_ATTR.has(name)) continue;

    if (name === 'src' && tag === 'img' && /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(value)) {
      parts.push(`src="${value}"`);
      continue;
    }
    if ((name === 'href' || name === 'src') && !isAllowedUrl(value)) continue;
    if (tag === 'iframe' && name === 'src' && !isAllowedIframeUrl(value)) continue;

    parts.push(`${name}="${encodeHtmlEntities(value)}"`);
  }

  if (tag === 'a' && href && isAllowedUrl(href)) {
    const abs = href.trim();
    if (/^https?:\/\//i.test(abs) && !abs.startsWith('https://nicaraguainformate.com')) {
      parts.push('target="_blank" rel="noopener noreferrer nofollow"');
    }
  }

  return parts.length ? ' ' + parts.join(' ') : '';
}

/**
 * Repara HTML mal anidado proveniente del pipeline editorial:
 *  - `<p><p>…</p></p>`  → un solo `<p>` (el navegador autocierra el externo
 *    y deja un <p> vacío que anula el ::first-letter y suma margen extra).
 *  - `<p><h2>…` / `<p><ul>…` → elimina el <p> vacío antes de un bloque.
 *  - `<p></p>` / `<p>&nbsp;</p>` vacíos → eliminados (gap vertical).
 * Los </p> huérfanos resultantes los ignora el parser de abajo.
 */
function repairMalformedParagraphs(input: string): string {
  return input
    // <p …><p …> → conserva solo el segundo <p> (el primero era envoltura vacía)
    .replace(/<p\b[^>]*>\s*(?=<p\b)/gi, '')
    // <p …> inmediatamente antes de un elemento de bloque → <p> vacío, se elimina
    .replace(/<p\b[^>]*>\s*(?=<(?:h[1-6]|ul|ol|dl|blockquote|figure|figcaption|table|thead|tbody|tfoot|tr|td|th|nav|aside|div|section|article|header|footer|hr|pre)\b)/gi, '')
    // párrafos vacíos (solo whitespace o &nbsp;)
    .replace(/<p\b[^>]*>(?:\s|&nbsp;|&#160;|&#x0*[aA]0;)*<\/p>/gi, '');
}

/**
 * Sanitizador de artículos basado en whitelist.
 * Lista blanca de etiquetas editoriales y atributos.
 * Los iframes se restringen a hosts conocidos y los enlaces externos se abren en pestaña segura.
 * No utiliza DOM ni lectura de archivos, es seguro para entornos serverless.
 */
export function sanitizeArticleHtml(dirty: string | undefined | null): string {
  if (!dirty) return '';

  const input = repairMalformedParagraphs(stripAICitationMarkers(dirty));
  const out: string[] = [];
  const tagStack: string[] = [];
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out.push(decodeHtmlEntities(input.slice(i)));
      break;
    }

    if (lt > i) {
      out.push(decodeHtmlEntities(input.slice(i, lt)));
    }

    const gt = input.indexOf('>', lt);
    if (gt === -1) {
      out.push(decodeHtmlEntities(input.slice(lt)));
      break;
    }

    const raw = input.slice(lt + 1, gt);
    if (raw.startsWith('!')) {
      i = gt + 1;
      continue;
    }

    const isEnd = raw[0] === '/';
    const token = isEnd ? raw.slice(1) : raw;
    const spaceIdx = token.search(/\s/);
    const tagName = (spaceIdx === -1 ? token : token.slice(0, spaceIdx)).toLowerCase().trim();
    const attrString = spaceIdx === -1 ? '' : token.slice(spaceIdx + 1);

    if (isEnd) {
      if (ALLOWED_TAGS.has(tagName) && !SELF_CLOSING.has(tagName)) {
        const pos = tagStack.lastIndexOf(tagName);
        if (pos !== -1) {
          while (tagStack.length > pos) {
            const t = tagStack.pop()!;
            if (ALLOWED_TAGS.has(t)) out.push(`</${t}>`);
          }
        }
      }
      i = gt + 1;
      continue;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      i = gt + 1;
      continue;
    }

    const attrs = parseAttrs(attrString);

    if (tagName === 'iframe') {
      const src = attrs.get('src');
      if (!src || !isAllowedIframeUrl(src)) {
        i = gt + 1;
        continue;
      }
    }

    const attrStringOut = buildAttrs(tagName, attrs);
    if (SELF_CLOSING.has(tagName)) {
      out.push(`<${tagName}${attrStringOut} />`);
    } else {
      out.push(`<${tagName}${attrStringOut}>`);
      tagStack.push(tagName);
    }

    i = gt + 1;
  }

  while (tagStack.length) {
    const t = tagStack.pop()!;
    if (ALLOWED_TAGS.has(t)) out.push(`</${t}>`);
  }

  return out.join('');
}

export { escapeJsonLd };
