import Link from 'next/link';
import OptimizedImage from './OptimizedImage';
import { getCategory } from '@/lib/constants';
import { formatDateES } from '@/lib/formateo';
import type { Noticia } from '@/lib/types';

interface NoticiasListProps {
  noticias: Noticia[];
}

export default function NoticiasList({ noticias }: NoticiasListProps) {
  if (!noticias.length) {
    return (
      <div className="ni-noticias-empty">
        <p>No hay noticias disponibles en este momento.</p>
        <Link href="/" className="ni-noticias-empty__link">Volver a la portada</Link>
      </div>
    );
  }

  const [featured, ...rest] = noticias;
  const featuredCat = getCategory(featured.categoria);

  return (
    <section className="ni-noticias-page" aria-label="Listado de noticias">
      {/* Noticia destacada */}
      <article className="ni-noticias-featured">
        <Link href={`/noticias/${featured.slug}`} className="ni-noticias-featured__link">
          <div className="ni-noticias-featured__image">
            {featured.imagen ? (
              <OptimizedImage 
                src={featured.imagen} 
                alt={featured.titulo} 
                variant="hero" 
                fill 
                priority={true}
                style={{ objectFit: 'cover' }}
              />
            ) : (
              <div className="ni-noticias-featured__placeholder">📰</div>
            )}
            <span className="ni-noticias-featured__category" style={{ backgroundColor: featuredCat.color }}>
              {featuredCat.name}
            </span>
          </div>
          <div className="ni-noticias-featured__content">
            <h2 className="ni-noticias-featured__title">{featured.titulo}</h2>
            {featured.resumen && (
              <p className="ni-noticias-featured__excerpt">{featured.resumen}</p>
            )}
            <div className="ni-noticias-featured__meta">
              <time dateTime={featured.fecha}>{formatDateES(featured.fecha)}</time>
              {featured.autor && <span>• {featured.autor}</span>}
            </div>
          </div>
        </Link>
      </article>

      {/* Grid de noticias */}
      <div className="ni-noticias-grid">
        {rest.map((n, index) => {
          const cat = getCategory(n.categoria);
          const isFirstRow = index < 3;
          return (
            <article key={n.slug} className={`ni-news-card ${isFirstRow ? 'ni-news-card--compact' : ''}`}>
              <Link href={`/noticias/${n.slug}`} className="ni-news-card__link">
                {n.imagen && (
                  <div className="ni-news-card__image-wrapper">
                    <OptimizedImage 
                      src={n.imagen} 
                      alt={n.titulo} 
                      variant="card" 
                      fill 
                      priority={index < 6}
                      style={{ objectFit: 'cover' }}
                    />
                    <span className="ni-news-card__category" style={{ backgroundColor: cat.color }}>
                      {cat.name}
                    </span>
                  </div>
                )}
                <div className="ni-news-card__content">
                  <h3 className="ni-news-card__title">{n.titulo}</h3>
                  {n.resumen && (
                    <p className="ni-news-card__excerpt">{n.resumen}</p>
                  )}
                  <div className="ni-news-card__meta">
                    <time dateTime={n.fecha} className="ni-news-card__date">
                      {formatDateES(n.fecha)}
                    </time>
                  </div>
                </div>
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}
