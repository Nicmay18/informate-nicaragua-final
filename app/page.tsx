import '@/app/home-redesign.css';
import HomePagePro from '@/components/HomePagePro';
import { getHomePageData } from '@/lib/db/homepage';
import { FirestoreOutageError } from '@/lib/data';
import { checkHomeDiversity } from '@/lib/home-balance';
import { checkBrandHealth } from '@/lib/brand-health';
import { getAdminDb } from '@/lib/firebase-admin';
import { auditHomepage } from '@/lib/supervisor';
import type { HomePageData } from '@/lib/db/homepage';
import type { Noticia } from '@/lib/types';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { logger } from '@/lib/logger';
import { buildNewsArticleJsonLdEnhanced } from '@/lib/seo/schema';
import { escapeJsonLd } from '@/lib/jsonld';
import { getCspNonce } from '@/lib/nonce';
import { getAuspiciadorPublico } from '@/lib/ads/server';
import { getAllEvergreen } from '@/lib/evergreen';

// ============================================================================
// ISR: la portada se regenera cada 30 minutos. Las noticias nuevas NO dependen
// de este TTL: cada publicación/edición ejecuta revalidateTag('noticias'),
// que invalida al instante el Data Cache y el árbol ISR. El TTL solo acota la
// deriva de contadores (vistas/trending), que no justifica regenerar ~2.000
// lecturas Firestore por minuto.
// ============================================================================
export const revalidate = 1800;

const getCachedHomepageAudit = unstable_cache(
  async () => auditHomepage(getAdminDb()),
  ['homepage-audit'],
  { revalidate: 300, tags: ['noticias'] }
);

const SITE_URL = 'https://nicaraguainformate.com';
const OG_IMAGE = `${SITE_URL}/logo.webp`;

/** Trunca descripción respetando límites de palabras para SERPs */
function smartTruncate(str: string, maxLen = 155): string {
  if (str.length <= maxLen) return str;
  const trimmed = str.slice(0, maxLen);
  const lastSpace = trimmed.lastIndexOf(' ');
  return lastSpace > 0 ? trimmed.slice(0, lastSpace) + '…' : trimmed + '…';
}

const META_DESC =
  'Noticias de Nicaragua en tiempo real. Cobertura de sucesos, nacionales, deportes, tecnología, espectáculos e internacionales desde Managua.';

const OG_DESC =
  'Portal de noticias líder de Nicaragua con cobertura verificada desde Managua y Estelí. Nacionales, sucesos, espectáculos, tecnología y deportes.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Nicaragua Informate — Noticias de Nicaragua en tiempo real',
    template: '%s | Nicaragua Informate',
  },
  description: smartTruncate(META_DESC),
  keywords: ['Nicaragua', 'noticias Nicaragua', 'Managua', 'sucesos', 'nacionales', 'internacionales', 'deportes', 'tecnología', 'espectáculos'],
  openGraph: {
    type: 'website',
    locale: 'es_NI',
    url: '/',
    siteName: 'Nicaragua Informate',
    title: 'Nicaragua Informate — Noticias de Nicaragua en tiempo real',
    description: smartTruncate(OG_DESC),
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Nicaragua Informate' }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@NicInformate',
    creator: '@NicInformate',
    title: 'Nicaragua Informate — Noticias de Nicaragua en tiempo real',
    description: smartTruncate(OG_DESC),
    images: [OG_IMAGE],
  },
  alternates: {
    canonical: '/',
    languages: { 'x-default': '/' },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  manifest: '/manifest.json',
  appleWebApp: {
    title: 'Nicaragua Informate',
    statusBarStyle: 'default',
  },
};

export default async function HomePage() {
  let data: HomePageData | null = null;

  try {
    data = await getHomePageData();

    const allVisible = [
      ...(data.hero ? [data.hero] : []),
      ...data.ultimas,
      ...data.enPortada,
      ...data.breaking,
      ...Object.values(data.porCategoria).flat(),
    ];

    const homeHealth = checkHomeDiversity(allVisible.slice(0, 30));
    if (!homeHealth.balanced) {
      logger.warn('[HomePage] Home Diversity Check:', homeHealth.alerts.join(' | '));
    }

    const brandHealth = checkBrandHealth(allVisible.slice(0, 10));
    const critical = brandHealth.filter((a) => a.level !== 'ok');
    if (critical.length > 0) {
      logger.warn('[HomePage] Brand Health:', critical.map((a) => a.message).join(' | '));
    }

    // Supervisor editorial de la homepage (Editor Jefe de portada).
    // Cacheado: auditar con la misma frecuencia que el ISR disparaba una
    // lectura de 60 documentos completos por regeneración solo para logging.
    try {
      const audit = await getCachedHomepageAudit();
      if (audit.issues.length > 0) {
        const criticalIssues = audit.issues.filter(i => i.severity === 'CRITICAL' || i.severity === 'IMPORTANT');
        const warnings = audit.issues.filter(i => i.severity === 'WARNING' || i.severity === 'OPTIMIZATION');
        if (criticalIssues.length > 0) {
          logger.error('[Supervisor Homepage] Problemas editoriales críticos:', criticalIssues.map(i => `[${i.domain}] ${i.problem}`).join(' | '));
        }
        if (warnings.length > 0) {
          logger.warn('[Supervisor Homepage] Advertencias:', warnings.map(i => `[${i.domain}] ${i.problem}`).join(' | '));
        }
      }
    } catch (auditErr) {
      logger.warn('[HomePage] No se pudo auditar homepage con el Supervisor:', auditErr);
    }
  } catch (error) {
    // Apagón real de Firestore ≠ corpus vacío: relanzar para que ISR sirva
    // la última versión buena cacheada en lugar de una portada falsa vacía.
    if (error instanceof FirestoreOutageError) throw error;
    logger.error('[HomePage] Error:', error);
  }

  // Top 6 noticias para structured data (Google puede mostrarlas en rich snippets / Top Stories)
  const topStories: Noticia[] = data ? [data.hero, ...data.ultimas].filter((n): n is Noticia => n !== null).slice(0, 6) : [];
  const homeItemList = topStories.length > 0
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Noticias principales — Nicaragua Informate',
        itemListElement: topStories.map((n, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${SITE_URL}/noticias/${n.slug}`,
          item: buildNewsArticleJsonLdEnhanced(n, `${SITE_URL}/noticias/${n.slug}`),
        })),
      }
    : null;

  const nonce = await getCspNonce();

  // Auspiciador de portada (posición 'portada'/'ambos'): rotación diaria
  // determinista, cacheada 60s. null si no hay campaña vigente.
  const sponsor = await getAuspiciadorPublico('portada').catch(() => null);

  return (
    <>
      {homeItemList && (
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: escapeJsonLd(homeItemList) }}
        />
      )}
      {data
        ? <HomePagePro data={data} sponsor={sponsor} guias={getAllEvergreen()} />
        : <HomePagePro data={{ hero: null, ultimas: [], enPortada: [], breaking: [], porCategoria: {}, masLeidas: [] }} sponsor={sponsor} guias={getAllEvergreen()} />}
    </>
  );
}
