import { describe, it, expect } from 'vitest';
import { markFirstParagraphForDropCap } from '@/lib/drop-cap';

describe('markFirstParagraphForDropCap', () => {
  it('marca el primer párrafo con texto real', () => {
    const html = '<p>Primera línea de la noticia.</p><p>Segunda línea.</p>';
    const out = markFirstParagraphForDropCap(html);
    expect(out).toContain('<p class="drop-cap">Primera línea de la noticia.</p>');
    expect(out).toContain('<p>Segunda línea.</p>');
  });

  it('ignora párrafos vacíos y que solo contienen imágenes', () => {
    const html = [
      '<p></p>',
      '<p>   </p>',
      '<p>&nbsp;</p>',
      '<p><img src="/a.jpg" alt=""></p>',
      '<p><br></p>',
      '<p>Texto real aquí.</p>',
    ].join('');
    const out = markFirstParagraphForDropCap(html);
    expect(out).toContain('<p class="drop-cap">Texto real aquí.</p>');
    // Solo un párrafo recibe la clase.
    expect(out.match(/drop-cap/g)?.length).toBe(1);
  });

  it('no afecta títulos, listas, tablas ni citas', () => {
    const html = '<h2>Título</h2><ul><li><p>Item</p></li></ul><table><tr><td><p>Celda</p></td></tr></table><blockquote><p>Cita</p></blockquote><p>Párrafo final.</p>';
    const out = markFirstParagraphForDropCap(html);
    expect(out).toContain('<p class="drop-cap">Párrafo final.</p>');
    expect(out).toContain('<p>Item</p>');
    expect(out).toContain('<p>Celda</p>');
    expect(out).toContain('<p>Cita</p>');
    expect(out.match(/drop-cap/g)?.length).toBe(1);
  });

  it('conserva clases existentes y evita duplicar drop-cap', () => {
    const html = '<p class="intro lead">Hola mundo.</p>';
    const out = markFirstParagraphForDropCap(html);
    expect(out).toContain('class="intro lead drop-cap"');
    const twice = markFirstParagraphForDropCap(out);
    expect(twice.match(/drop-cap/g)?.length).toBe(1);
  });

  it('devuelve el HTML intacto si no hay párrafo válido', () => {
    const html = '<h2>Solo título</h2><p><img src="/x.jpg"></p>';
    expect(markFirstParagraphForDropCap(html)).toBe(html);
    expect(markFirstParagraphForDropCap('')).toBe('');
  });
});
