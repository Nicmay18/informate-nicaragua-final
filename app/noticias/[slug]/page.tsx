import ArticlePage from '@/components/ArticlePage';
import { getNewsBySlug, getRelatedNews } from '@/lib/data';
import { notFound, permanentRedirect, unstable_rethrow } from 'next/navigation';
import type { Metadata } from 'next';
import { isRenderableArticle } from '@/lib/editorial/canonical';
import { isSensitiveArticle } from '@/lib/editorial-cleanup';
import {
  buildNewsArticleJsonLdEnhanced,
  buildBreadcrumbJsonLdEnhanced,
  buildOrganizationJsonLdEnhanced,
  buildWebSiteJsonLdEnhanced,
} from '@/lib/seo/schema';
import { generateOptimizedTitle, validateTitle, type NoticiaTipo } from '@/lib/seo/title';
import { resolveEffectiveSeo } from '@/lib/seo/effective';
import { normalizeEditorialTitle } from '@/lib/formateo';
import { getHeroImageUrl } from '@/lib/image-utils';
import { escapeJsonLd } from '@/lib/jsonld';
import { logger } from '@/lib/logger';
import { getCspNonce } from '@/lib/nonce';
import { unstable_cache } from 'next/cache';
import type { RelatedLink } from '@/lib/article-links';
import { getAuspiciadorPublico } from '@/lib/ads/server';

export const revalidate = 3600;
export const dynamicParams = true;

const NOTICIA_TIPOS: ReadonlyArray<NoticiaTipo> = [
  'Tecnología',
  'Sucesos',
  'Nacionales',
  'Deportes',
  'Internacionales',
  'Espectáculos',
  'General',
];

function toNoticiaTipo(value: string): NoticiaTipo {
  return NOTICIA_TIPOS.includes(value as NoticiaTipo) ? (value as NoticiaTipo) : 'General';
}

const getCachedNewsBySlug = unstable_cache(
  async (slug: string) => getNewsBySlug(slug),
  ['noticia-by-slug'],
  { revalidate: 300, tags: ['noticias'] }
);

const getCachedRelated = unstable_cache(
  async (categoria: string, excludeSlug: string) => getRelatedNews(categoria, excludeSlug, 6),
  ['related-news'],
  { revalidate: 3600, tags: ['noticias'] }
);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  try {
    const { slug } = await params;
    const noticia = await getCachedNewsBySlug(slug);
    if (!noticia || !isRenderableArticle(noticia)) {
      notFound();
    }

    if (noticia.slug && noticia.slug !== slug) {
      permanentRedirect(`/noticias/${noticia.slug}`);
    }

    const normalizedSlug = noticia.slug || slug;
    const url = `https://nicaraguainformate.com/noticias/${normalizedSlug}`;
    const category = noticia.categoria || 'General';
    const seoTipo = toNoticiaTipo(category);

    const originalValidation = validateTitle(noticia.titulo);
    const seoTitleResult = generateOptimizedTitle({
      tipo: seoTipo,
      tituloOriginal: noticia.titulo,
      lugar: 'Nicaragua',
      palabraClave: noticia.titulo.split(' ').slice(0, 3).join(' '),
      contexto: noticia.resumen?.substring(0, 40),
    });
    const titleValidation = validateTitle(seoTitleResult);

    // El título editorial es la fuente de verdad: la plantilla SEO solo se
    // usa cuando el título original es severamente deficiente (score < 50).
    // Antes (umbral 70) el template ganaba sobre títulos buenos y producía
    // concatenaciones robóticas tipo "X deja afectados en Nicaragua X".
    let finalTitle = originalValidation.score >= 50
      ? noticia.titulo
      : (titleValidation.score >= 70 ? seoTitleResult : noticia.titulo);

    if (finalTitle.length > 60) {
      const cutAt = finalTitle.lastIndexOf(' ', 57);
      finalTitle = cutAt > 0 ? finalTitle.slice(0, cutAt) + '…' : finalTitle.slice(0, 57) + '…';
    }

    const { description, keywords, imageAlt } = resolveEffectiveSeo(noticia);
    const authorName = noticia.autor || 'Redacción Nicaragua Informate';

    const shouldNoindex = !!noticia.noindex;
    const socialTitle = normalizeEditorialTitle(noticia.titulo) || finalTitle;

    const rawImage = noticia.imagen
      ? getHeroImageUrl(noticia.imagen.startsWith('http') ? noticia.imagen : `https://nicaraguainformate.com${noticia.imagen}`, 1200)
      : 'https://nicaraguainformate.com/logo.webp';

    // Facebook requiere URL absoluta para OG image
    const absoluteImage = rawImage.startsWith('/')
      ? `https://nicaraguainformate.com${rawImage}`
      : rawImage;

    return {
      title: { absolute: finalTitle },
      description,
      authors: [{ name: authorName }],
      alternates: { canonical: url },
      openGraph: {
        title: socialTitle,
        description,
        url,
        siteName: 'Nicaragua Informate',
        locale: 'es_NI',
        type: 'article',
        publishedTime: noticia.fecha,
        modifiedTime: noticia.fechaActualizacion || noticia.fecha,
        section: category,
        images: [{ url: absoluteImage, width: 1200, height: 630, alt: imageAlt }],
      },
      twitter: {
        card: 'summary_large_image',
        title: socialTitle,
        description,
        images: [absoluteImage],
      },
      robots: shouldNoindex
        ? { index: false, follow: false }
        : {
            index: true,
            follow: true,
            googleBot: {
              index: true,
              follow: true,
              'max-snippet': -1,
              'max-image-preview': 'large',
              'max-video-preview': -1,
            },
          },
      other: {
        'article:author': authorName,
        'article:section': category,
        'article:published_time': noticia.fecha,
        'article:modified_time': noticia.fechaActualizacion || noticia.fecha,
        keywords: keywords.split(',').map((k: string) => k.trim()).filter(Boolean),
        // Artículo sensible por CONTENIDO (muerte, violencia sexual, etc.):
        // AdSenseGlobal no carga el script ni se montan unidades manuales.
        ...(isSensitiveArticle(noticia.titulo, noticia.resumen, noticia.contenido)
          ? { 'adsense-block': 'true' }
          : {}),
      },
    };
  } catch (err) {
    unstable_rethrow(err);
    logger.error('[article-metadata] Data unavailable');
    throw err;
  }
}

export default async function NewsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let noticia: Awaited<ReturnType<typeof getNewsBySlug>> = null;
  let related: Awaited<ReturnType<typeof getRelatedNews>> = [];

  try {
    noticia = await getCachedNewsBySlug(slug);
  } catch (error) {
    logger.error('[article-page] Data unavailable');
    throw error;
  }

  if (!noticia || !isRenderableArticle(noticia)) return notFound();

  if (noticia.slug && noticia.slug !== slug) {
    permanentRedirect(`/noticias/${noticia.slug}`);
  }

  try {
    related = await getCachedRelated(noticia.categoria, noticia.slug);
  } catch (error) {
    logger.error('Error cargando relacionadas:', error);
    related = [];
  }

  // Enlace inteligente a guías evergreen: si la noticia menciona trámites/diáspora, enlazar a la guía correspondiente
  // Esto aumenta PV/sesión y lleva tráfico de noticias hacia superficies de mayor RPM (EE.UU./España)
  const textToMatch = `${noticia.titulo} ${noticia.resumen}`.toLowerCase();
  const evergreenLinks: RelatedLink[] = [];
  const guideKeywords: { kw: string; slug: string; title: string }[] = [
    { kw: 'apostill|apostilla|notarial|legalizar', slug: 'apostillar-documentos-nicaragua-2026', title: 'Cómo apostillar documentos en Nicaragua (2026)' },
    { kw: 'apostillar.*estados unidos|apostilla.*eeuu|notarial.*eeuu', slug: 'apostillar-documentos-eeuu-para-nicaragua', title: 'Apostillar documentos en EE.UU. para Nicaragua' },
    { kw: 'consul|consulado|cancillería|pasaporte.*consul|registro civil', slug: 'tramites-consulares-nicaragua-en-estados-unidos', title: 'Trámites consulares de Nicaragua en EE.UU.' },
    { kw: 'antecedente|record policial|conducta|penal|ficha', slug: 'certificado-antecedente-penal-nicaragua-desde-el-extranjero', title: 'Antecedente penal desde el extranjero' },
    { kw: 'nie|empadronamiento|residencia|nacionalidad|españa', slug: 'nicaraguenses-en-espana-tramites-nie-nacionalidad', title: 'Trámites para nicaragüenses en España' },
    { kw: 'poder.*notarial|poder consular|notario.*extranjero', slug: 'poder-notarial-desde-el-extranjero-para-tramites-en-nicaragua', title: 'Poder notarial desde el extranjero' },
    { kw: 'pasaporte.*consul|pasaporte.*exterior|renovar.*pasaporte', slug: 'pasaporte-nicaragua-desde-el-extranjero', title: 'Pasaporte nicaragüense en el extranjero' },
    { kw: 'h-2b|visa.*trabajo|trabajador.*eeuu|trabajo.*temporal', slug: 'visa-h2b-trabajadores-nicaraguenes-estados-unidos', title: 'Visa H-2B para nicaragüenses en EE.UU.' },
    { kw: 'tramite.*migratorio|migrante|extranjero|costa rica|eeuu|espana', slug: 'tramites-migratorios-nicaraguenses-costa-rica-eeuu-espana-2026', title: 'Trámites migratorios de nicaragüenses' },
    { kw: 'anular.*recurso|recurso.*policial|limpiar.*record|borrar.*antecedente', slug: 'anular-recurso-policial-nicaragua-2026', title: 'Cómo anular el récord policial' },
  ];
  for (const { kw, slug, title } of guideKeywords) {
    const regex = new RegExp(kw, 'i');
    if (regex.test(textToMatch)) {
      evergreenLinks.push({ url: `/guia/${slug}`, anchor: title, type: 'evergreen' });
    }
  }

  // Si la noticia tiene related_links en Firestore, usarlos; si no, derivar de related (ya cargado)
  // Evita una consulta adicional getNews(50) + generateInternalLinks en cada render.
  let internalLinks: RelatedLink[] = [...evergreenLinks];
  if (noticia.related_links && noticia.related_links.length > 0) {
    internalLinks = internalLinks.concat(noticia.related_links);
  } else if (related.length > 0) {
    internalLinks = internalLinks.concat(related.slice(0, 5).map((r) => ({
      url: `/noticias/${r.slug}`,
      anchor: r.titulo,
      type: 'related',
    })));
  }

  // Pasar internalLinks al ArticlePage via related_links del noticia
  const noticiaWithLinks = internalLinks.length > 0
    ? { ...noticia, related_links: internalLinks }
    : noticia;

  // Auspiciador vigente (publicidad directa) — null si no hay campaña activa
  const sponsor = await getAuspiciadorPublico('articulo');

  const url = `https://nicaraguainformate.com/noticias/${noticia.slug}`;

  const wordCount = noticia.contenido
    ? noticia.contenido.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length > 0).length
    : 0;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const nonce = await getCspNonce();

  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildOrganizationJsonLdEnhanced()) }} />
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildWebSiteJsonLdEnhanced()) }} />
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildNewsArticleJsonLdEnhanced(noticia, url, readingTime)) }} />
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildBreadcrumbJsonLdEnhanced(noticia.categoria, noticia.slug, noticia.titulo)) }} />
      <ArticlePage noticia={noticiaWithLinks} related={related} sponsor={sponsor} />
    </>
  );
}
