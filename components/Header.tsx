'use client';

import Link from 'next/link';

const NoPrefetchLink = (props: React.ComponentProps<typeof Link>) => (
  <Link {...props} prefetch={false} />
);
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import { memo, useState, useEffect, useRef } from 'react';
import { RelativeTime } from '@/components/ClientTime';

const CATEGORIES = [
  { slug: 'sucesos', label: 'Sucesos' },
  { slug: 'nacionales', label: 'Nacionales' },
  { slug: 'espectaculos', label: 'Espectáculos' },
  { slug: 'deportes', label: 'Deportes' },
  { slug: 'tecnologia', label: 'Tecnología' },
  { slug: 'internacionales', label: 'Internacionales' },
];

const NAV_LINKS = [
  { href: '/', label: 'Inicio' },
  ...CATEGORIES.map(c => ({ href: `/categoria/${c.slug}`, label: c.label })),
];

type MiniNoticia = { id: string; slug: string; titulo: string; fecha?: string };

function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [catNews, setCatNews] = useState<Record<string, MiniNoticia[]>>({});
  const [loadingCat, setLoadingCat] = useState<string | null>(null);
  const fetchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const fetchCategoryNews = async (slug: string) => {
    if (catNews[slug]) return;
    setLoadingCat(slug);
    try {
      const res = await fetch(`/api/list-all?categoria=${slug}&limit=5`, { cache: 'force-cache' });
      const data = await res.json();
      const items = data.articles || data;
      if (Array.isArray(items)) {
        setCatNews(prev => ({ ...prev, [slug]: items.slice(0, 5).map((n: any) => ({ id: n.id, slug: n.slug, titulo: n.titulo, fecha: n.fecha })) }));
      }
    } catch {
      // silent fail
    } finally {
      setLoadingCat(null);
    }
  };

  const handleCatEnter = (slug: string) => {
    if (fetchTimeoutRef.current) clearTimeout(fetchTimeoutRef.current);
    fetchTimeoutRef.current = setTimeout(() => {
      setHoveredCat(slug);
      fetchCategoryNews(slug);
    }, 50);
  };

  const handleCatLeave = () => {
    if (fetchTimeoutRef.current) clearTimeout(fetchTimeoutRef.current);
    setHoveredCat(null);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/buscar?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
      setSearchQuery('');
    }
  };

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <>
      <header className={`ni-header ${scrolled ? 'ni-header--scrolled' : ''}`}>
        <div className="ni-header__inner">
          <NoPrefetchLink href="/" className="ni-logo" aria-label="Nicaragua Informate — Ir a la portada">
            <Image
              src="/logo.webp"
              alt=""
              width={128}
              height={128}
              sizes="128px"
              className="ni-logo__img"
            />
            <div className="ni-logo__text">
              <span className="ni-logo__wordmark">NICARAGUA</span>
              <span className="ni-logo__wordmark-sub">INFORMATE</span>
            </div>
          </NoPrefetchLink>

          <nav className="ni-header__nav" aria-label="Navegación principal">
            <ul className="ni-nav">
              {NAV_LINKS.map((link) => {
                const cat = CATEGORIES.find(c => `/categoria/${c.slug}` === link.href);
                const active = isActive(link.href);
                return (
                  <li
                    key={link.href}
                    className={`ni-nav-item ${active ? 'ni-nav-item--active' : ''}`}
                    onMouseEnter={cat ? () => handleCatEnter(cat.slug) : undefined}
                    onMouseLeave={cat ? handleCatLeave : undefined}
                  >
                    <NoPrefetchLink
                      href={link.href}
                      className={`ni-nav-link ${active ? 'ni-nav-link--active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                      {link.label}
                    </NoPrefetchLink>
                    {cat && hoveredCat === cat.slug && (
                      <div className="ni-nav-dropdown" role="menu">
                        <div className="ni-nav-dropdown__header">
                          <span>{cat.label}</span>
                          <NoPrefetchLink href={`/categoria/${cat.slug}`} className="ni-nav-dropdown__more">Ver todas →</NoPrefetchLink>
                        </div>
                        <ul className="ni-nav-dropdown__list">
                          {loadingCat === cat.slug && !catNews[cat.slug] ? (
                            <li className="ni-nav-dropdown__loading">Cargando…</li>
                          ) : (catNews[cat.slug] || []).length === 0 ? (
                            <li className="ni-nav-dropdown__loading">Sin noticias recientes</li>
                          ) : (
                            (catNews[cat.slug] || []).map((n) => (
                              <li key={n.id}>
                                <NoPrefetchLink href={`/noticias/${n.slug}`} className="ni-nav-dropdown__link">
                                  <span className="ni-nav-dropdown__title">{n.titulo}</span>
                                  {n.fecha && <span className="ni-nav-dropdown__time"><RelativeTime date={n.fecha} /></span>}
                                </NoPrefetchLink>
                              </li>
                            ))
                          )}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="ni-header__actions">
            <NoPrefetchLink href="/radio" className="ni-live-btn" aria-label="Radio en vivo">
              <span className="ni-live-dot" aria-hidden="true" />
              <span className="ni-live-btn__text">EN VIVO</span>
            </NoPrefetchLink>

            <div className={`ni-search-container ${searchOpen ? 'ni-search-container--open' : ''}`}>
              <form onSubmit={handleSearch} className="ni-search-form">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar noticias..."
                  aria-label="Buscar noticias"
                  className="ni-search-input"
                />
              </form>
              <button
                className="ni-search-btn"
                onClick={() => setSearchOpen(!searchOpen)}
                aria-label={searchOpen ? 'Cerrar búsqueda' : 'Abrir búsqueda'}
                aria-expanded={searchOpen}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </button>
            </div>

            <button
              className="ni-hamburger"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Menú"
              aria-expanded={menuOpen}
            >
              <span /><span /><span />
            </button>
          </div>
        </div>
      </header>

      {/* Menú móvil mejorado */}
      {menuOpen && (
        <div className="ni-mobile-menu" role="dialog" aria-modal="true">
          <div className="ni-mobile-menu__overlay" onClick={() => setMenuOpen(false)} role="button" aria-label="Cerrar menú" tabIndex={-1} />
          <nav className="ni-mobile-menu__content">
            <button
              className="ni-mobile-menu__close"
              onClick={() => setMenuOpen(false)}
              aria-label="Cerrar menú"
            >
              ✕
            </button>
            <div className="ni-mobile-menu__header">
              <Image
                src="/logo.webp"
                alt="Nicaragua Informate"
                width={40}
                height={40}
                className="ni-mobile-menu__logo"
              />
              <div>
                <span className="ni-mobile-menu__brand">NICARAGUA</span>
                <span className="ni-mobile-menu__brand-sub">INFORMATE</span>
              </div>
            </div>
            <ul className="ni-mobile-menu__nav">
              {NAV_LINKS.map((link) => {
                const active = isActive(link.href);
                return (
                  <li key={link.href} className={active ? 'ni-mobile-menu__item--active' : ''}>
                    <NoPrefetchLink
                      href={link.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={active ? 'ni-mobile-menu__link--active' : ''}
                    >
                      {link.label}
                    </NoPrefetchLink>
                  </li>
                );
              })}
              <li><NoPrefetchLink href="/radio" onClick={() => setMenuOpen(false)}>Radio en vivo</NoPrefetchLink></li>
            </ul>
          </nav>
        </div>
      )}
    </>
  );
}

export default memo(Header);
