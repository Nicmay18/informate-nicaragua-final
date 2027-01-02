'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { Noticia } from '@/lib/types';
import { CATEGORIES } from '@/lib/constants';
import NewsCard from '@/components/NewsCard';
import LinkPending from '@/components/LinkPending';
import { extractoSeguro } from '@/lib/eeat-helpers';
import { formatDateTime, tiempoLectura } from '@/lib/formateo';
import { getResponsiveImageUrl } from '@/lib/image-utils';

const CATEGORY_NAV_SLUGS = [
  'sucesos',
  'nacionales',
  'espectaculos',
  'deportes',
  'tecnologia',
  'internacionales',
] as const;

const FALLBACK_ACCENT = '#0E6E6A';

interface CategoryPageProProps {
  noticias: Noticia[];
  categoryName: string;
  categorySlug: string;
  page?: number;
  totalCount?: number;
}

function findCategory(slug: string, name: string) {
  return CATEGORIES.find((cat) => cat.slug === slug || cat.name === name);
}

function readingMinutes(noticia: Noticia): number {
  if (typeof noticia.palabras === 'number' && noticia.palabras > 0) {
    return Math.max(1, Math.ceil(noticia.palabras / 200));
  }
  return tiempoLectura(noticia.resumen || '');
}

function cardPresentation(index: number): { variant: 'horizontal' | 'compact' | 'default'; layout: 'lead' | 'compact' | 'standard' } {
  if (index === 0) return { variant: 'horizontal', layout: 'lead' };
  if (index === 3) return { variant: 'compact', layout: 'compact' };
  return { variant: 'default', layout: 'standard' };
}

export default function CategoryPagePro({ noticias, categoryName, categorySlug, page = 1, totalCount = 0 }: CategoryPageProProps) {
  const currentCategory = findCategory(categorySlug, categoryName);
  const accent = currentCategory?.color || FALLBACK_ACCENT;
  const description = currentCategory?.description || `Últimas noticias de ${categoryName} en Nicaragua, ordenadas de la más reciente a la más antigua.`;
  const [featured, ...rest] = noticias;
  const featuredDek = featured ? extractoSeguro(featured.resumen) : '';
  const navCategories = CATEGORY_NAV_SLUGS
    .map((slug) => CATEGORIES.find((cat) => cat.slug === slug))
    .filter((cat): cat is (typeof CATEGORIES)[number] => Boolean(cat));

  return (
    <div
      className="rd-cat-page"
      style={{ '--cat-accent': accent } as CSSProperties}
    >
      <nav className="rd-cat-breadcrumb" aria-label="Miga de pan">
        <Link href="/">Inicio</Link>
        <span className="rd-cat-breadcrumb__sep" aria-hidden="true">/</span>
        <Link href="/noticias">Noticias</Link>
        <span className="rd-cat-breadcrumb__sep" aria-hidden="true">/</span>
        <span aria-current="page">{categoryName}</span>
      </nav>

      <header className="rd-cat-header">
        <div className="rd-cat-header__main">
          <p className="rd-cat-eyebrow">Sección editorial</p>
          <h1 className="rd-cat-title">{categoryName}</h1>
          <p className="rd-cat-desc">{description}</p>
          <div className="rd-cat-meta">
            {totalCount > 0 && <span>{totalCount.toLocaleString('es-NI')} publicaciones</span>}
            <span>Página {page}</span>
            <span>Orden cronológico</span>
          </div>
        </div>

        <nav className="rd-cat-sections" aria-label="Explorar secciones">
          <span className="rd-cat-sections__label">Secciones</span>
          {navCategories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/categoria/${cat.slug}`}
              className={`rd-cat-section-link${cat.slug === categorySlug ? ' rd-cat-section-link--active' : ''}`}
              aria-current={cat.slug === categorySlug ? 'page' : undefined}
            >
              {cat.name}<LinkPending />
            </Link>
          ))}
        </nav>
      </header>

      {noticias.length === 0 ? (
        <div className="rd-cat-empty">
          <p className="rd-cat-empty__kicker">Sección en preparación</p>
          <h2 className="rd-cat-empty__title">Aún no hay publicaciones en {categoryName}</h2>
          <p className="rd-cat-empty__text">
            Cuando existan notas verificadas en esta sección aparecerán aquí ordenadas por fecha de publicación.
          </p>
          <div className="rd-cat-empty__actions">
            <Link href="/noticias" className="rd-cat-empty__primary">Ver todas las noticias</Link>
            <Link href="/" className="rd-cat-empty__secondary">Volver a la portada</Link>
          </div>
        </div>
      ) : (
        <>
          {featured && (
            <section className="rd-cat-featured" aria-labelledby="rd-cat-featured-title">
              <Link href={`/noticias/${featured.slug}`} className="rd-cat-featured__media" tabIndex={-1} aria-hidden="true">
                <Image
                  src={getResponsiveImageUrl(featured.imagen)}
                  alt=""
                  fill
                  priority
                  sizes="(max-width: 880px) 100vw, 720px"
                  style={{ objectFit: 'cover' }}
                />
                {featured.pieFoto && <span className="rd-cat-featured__credit">{featured.pieFoto}</span>}
              </Link>

              <div className="rd-cat-featured__content">
                <span className="rd-cat-featured__kicker">{featured.categoria || categoryName}</span>
                <h2 id="rd-cat-featured-title" className="rd-cat-featured__title">
                  <Link href={`/noticias/${featured.slug}`}>{featured.titulo}</Link>
                </h2>
                {featuredDek && <p className="rd-cat-featured__dek">{featuredDek}</p>}
                <div className="rd-cat-featured__meta">
                  <time dateTime={featured.fecha}>{formatDateTime(featured.fecha)}</time>
                  {featured.autor && <span className="rd-cat-featured__author">{featured.autor}</span>}
                  <span>{readingMinutes(featured)} min de lectura</span>
                </div>
                <Link href={`/noticias/${featured.slug}`} className="rd-cat-featured__cta">
                  Leer noticia completa <span aria-hidden="true">→</span>
                </Link>
              </div>
            </section>
          )}

          {rest.length > 0 && (
            <section className="rd-cat-listing" aria-labelledby="rd-cat-listing-title">
              <div className="rd-cat-listing__head">
                <h2 id="rd-cat-listing-title">Últimas publicaciones</h2>
                <span className="rd-cat-listing__count">{rest.length} en esta página</span>
              </div>
              <div className="rd-cat-grid">
                {rest.map((noticia, index) => {
                  const presentation = cardPresentation(index);
                  return (
                    <div
                      key={noticia.slug}
                      className={`rd-cat-card rd-cat-card--${presentation.layout}`}
                    >
                      <NewsCard
                        noticia={noticia}
                        variant={presentation.variant}
                        priority={index < 3}
                        relativeTime={true}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <footer className="rd-cat-footer">
        <p className="rd-cat-footer__text">
          ¿Buscas otra sección? Explora el índice completo de noticias o vuelve a la portada.
        </p>
        <div className="rd-cat-footer__actions">
          <Link href="/noticias" className="rd-cat-footer__link">Ver todas las noticias</Link>
          <Link href="/" className="rd-cat-footer__link">Volver a la portada</Link>
        </div>
      </footer>
    </div>
  );
}
