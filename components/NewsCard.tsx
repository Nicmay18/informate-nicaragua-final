import Link from 'next/link';
import Image from 'next/image';
import { getCategory } from '@/lib/constants';
import { formatDateES } from '@/lib/formateo';
import { RelativeTime } from '@/components/ClientTime';
import type { Noticia } from '@/lib/types';

interface NewsCardProps {
  noticia: Noticia;
  variant?: 'default' | 'featured' | 'compact' | 'horizontal';
  priority?: boolean;
  showImage?: boolean;
  relativeTime?: boolean;
}

export default function NewsCard({ noticia, variant = 'default', priority = false, showImage = true, relativeTime = false }: NewsCardProps) {
  const cat = getCategory(noticia.categoria);
  
  const baseClasses = 'ni-news-card';
  const variantClasses = {
    default: 'ni-news-card--default',
    featured: 'ni-news-card--featured',
    compact: 'ni-news-card--compact',
    horizontal: 'ni-news-card--horizontal',
  };

  return (
    <article className={`${baseClasses} ${variantClasses[variant]}`}>
      <Link href={`/noticias/${noticia.slug}`} className="ni-news-card__link">
        {showImage && noticia.imagen && (
          <div className="ni-news-card__image-wrapper">
            <Image
              src={noticia.imagen}
              alt={noticia.titulo}
              fill
              sizes={variant === 'featured' ? '(max-width: 768px) 100vw, 60vw' : '(max-width: 768px) 100vw, 33vw'}
              style={{ objectFit: 'cover' }}
              quality={75}
              priority={priority}
            />
            <span className="ni-news-card__category" style={{ backgroundColor: cat.color }}>
              {cat.name}
            </span>
          </div>
        )}
        
        <div className="ni-news-card__content">
          <h3 className="ni-news-card__title">{noticia.titulo}</h3>
          {noticia.resumen && variant !== 'compact' && (
            <p className="ni-news-card__excerpt">{noticia.resumen}</p>
          )}
          <div className="ni-news-card__meta">
            {relativeTime ? (
              <time dateTime={noticia.fecha} className="ni-news-card__date">
                <RelativeTime date={noticia.fecha} />
              </time>
            ) : (
              <time dateTime={noticia.fecha} className="ni-news-card__date">
                {formatDateES(noticia.fecha)}
              </time>
            )}
            {noticia.autor && variant !== 'compact' && (
              <span className="ni-news-card__author">{noticia.autor}</span>
            )}
          </div>
        </div>
      </Link>
    </article>
  );
}
