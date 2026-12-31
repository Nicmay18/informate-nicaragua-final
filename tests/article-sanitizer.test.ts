import { describe, it, expect } from 'vitest';
import { stripAICitationMarkers, cleanArticleBody, sanitizeArticleHtml } from '@/lib/sanitize';
import { isToxicSlug } from '@/lib/seo-toxic';

describe('article sanitizer', () => {
  it('removes :contentReference[oaicite:N]{index=N} markers', () => {
    const dirty =
      'Apple presentó el iPhone Duo.:contentReference[oaicite:1]{index=1} Más detalles.';
    const clean = stripAICitationMarkers(dirty);
    expect(clean).not.toContain('contentReference');
    expect(clean).not.toContain('oaicite');
    expect(clean).toBe('Apple presentó el iPhone Duo. Más detalles.');
  });

  it('removes multiple citation markers', () => {
    const dirty =
      'Texto.:contentReference[oaicite:2]{index=2} Otro.:contentReference[oaicite:3]{index=3} Fin.';
    const clean = stripAICitationMarkers(dirty);
    expect(clean).not.toContain('contentReference');
    expect(clean).toBe('Texto. Otro. Fin.');
  });

  it('cleanArticleBody is an alias that removes markers', () => {
    const dirty = 'Hola :contentReference[oaicite:0]{index=0} mundo';
    expect(cleanArticleBody(dirty)).toBe('Hola mundo');
  });
});

describe('sanitizeArticleHtml — reparación de párrafos mal anidados', () => {
  it('colapsa <p><p>…</p></p> en un solo párrafo', () => {
    const dirty = '<p><p>Cuando se acerca el Año Nuevo, es común hablar de propósitos.</p>\n</p>';
    const clean = sanitizeArticleHtml(dirty);
    expect(clean.match(/<p>/g)).toHaveLength(1);
    expect(clean).toContain('Cuando se acerca el Año Nuevo');
  });

  it('elimina el <p> vacío antes de un encabezado', () => {
    const dirty = '<p><h2>1. ¿Cómo me sentí?</h2> <p>Esta pregunta parece sencilla.</p>\n</p>';
    const clean = sanitizeArticleHtml(dirty);
    expect(clean.startsWith('<h2>')).toBe(true);
    expect(clean).toContain('Esta pregunta parece sencilla.');
    expect(clean.match(/<p>/g)).toHaveLength(1);
  });

  it('elimina párrafos vacíos', () => {
    const dirty = '<p></p><p>Texto real.</p><p>&nbsp;</p>';
    const clean = sanitizeArticleHtml(dirty);
    expect(clean.match(/<p>/g)).toHaveLength(1);
    expect(clean).toContain('Texto real.');
  });

  it('conserva párrafos legítimos con formato inline', () => {
    const dirty = '<p>Primero <strong>negrita</strong> y <a href="https://example.com">enlace</a>.</p><p>Segundo párrafo.</p>';
    const clean = sanitizeArticleHtml(dirty);
    expect(clean.match(/<p>/g)).toHaveLength(2);
    expect(clean).toContain('<strong>negrita</strong>');
    expect(clean).toContain('Segundo párrafo.');
  });
});

describe('isToxicSlug', () => {
  it('blocks the fabricated iPhone Duo article', () => {
    expect(isToxicSlug('apple-presenta-el-iphone-duo-su-primer-modelo-plegable')).toBe(true);
    expect(isToxicSlug('noticia-normal')).toBe(false);
    expect(isToxicSlug('')).toBe(false);
  });
});
