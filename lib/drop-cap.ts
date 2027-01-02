/**
 * Marca el primer párrafo real de contenido para aplicar drop cap (letra capital).
 * Ignora párrafos vacíos, párrafos que solo contienen imágenes, y elementos no textuales.
 */

export function markFirstParagraphForDropCap(html: string): string {
  if (!html) return html;

  // Rangos excluidos: el drop cap solo aplica al primer párrafo del CUERPO.
  // Párrafos dentro de listas, tablas, figuras, citas o encabezados no cuentan.
  const excludedRanges: Array<[number, number]> = [];
  const excludedRegex = /<(ul|ol|table|figure|blockquote|h[1-6])\b[\s\S]*?<\/\1>/gi;
  let excludedMatch: RegExpExecArray | null;
  while ((excludedMatch = excludedRegex.exec(html)) !== null) {
    excludedRanges.push([excludedMatch.index, excludedMatch.index + excludedMatch[0].length]);
  }
  const isExcluded = (index: number) =>
    excludedRanges.some(([start, end]) => index >= start && index < end);

  // Buscar todos los párrafos
  const pRegex = /<p([^>]*)>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  let firstPIndex = -1;
  let firstPContent = '';
  let firstPAttrs = '';
  let fullMatch = '';

  // Encontrar el primer párrafo con texto real
  while ((match = pRegex.exec(html)) !== null) {
    if (isExcluded(match.index)) continue;

    const attrs = match[1];
    const content = match[2];

    // Limpiar contenido para verificar si tiene texto real
    const cleanContent = content
      .replace(/<[^>]+>/g, '') // Eliminar tags HTML
      .replace(/&nbsp;|&#160;/gi, ' ') // Reemplazar espacios
      .replace(/\s+/g, ' ') // Normalizar espacios
      .trim();

    // Si tiene texto real (mínimo 2 caracteres), este es el primer párrafo válido
    if (cleanContent.length >= 2) {
      firstPIndex = match.index;
      firstPContent = content;
      firstPAttrs = attrs;
      fullMatch = match[0];
      break;
    }
  }

  // Si no encontramos un párrafo válido, retornar el HTML original
  if (firstPIndex === -1) {
    return html;
  }

  // Reconstruir el HTML con la clase drop-cap en el primer párrafo válido
  const before = html.slice(0, firstPIndex);
  const after = html.slice(firstPIndex + fullMatch.length);

  // Agregar la clase drop-cap si no tiene ya una clase
  const hasClass = /\bclass\s*=/i.test(firstPAttrs);
  const newAttrs = hasClass
    ? firstPAttrs.replace(/class\s*=\s*["']([^"']*)["']/i, (_m, existingClasses) => {
        const classes = existingClasses.split(/\s+/).filter((c: string) => c && c !== 'drop-cap');
        return `class="${classes.join(' ')} drop-cap"`;
      })
    : `${firstPAttrs} class="drop-cap"`;

  return `${before}<p${newAttrs}>${firstPContent}</p>${after}`;
}
