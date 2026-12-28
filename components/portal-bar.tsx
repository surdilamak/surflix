/**
 * PortalBar — the same single bar on top of Request Hub and Reference, one line: logo (to landing)
 * + portal name, local links, site choice (pill, the active one orange) and language choice.
 * The bar sticks to the top (sticky) on all pages.
 * On phones: site pill + hamburger button; the hamburger menu holds local links, language, and
 * a link to the Surflix home. Colors via --pb-bg / --pb-ink so it blends into each site's dark surface.
 * Signed in, a notification bell (components/notify-bell.tsx) sits before the account entry; it stays
 * in the bar on phones (next to the hamburger) because it is the "there is an update" signal.
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useLang } from '@/components/connections/lang-provider';
import { NotifyBell } from '@/components/notify-bell';
import './portal-bar.css';

export type PortalSite = 'hub' | 'reference';

function LangPills({ className, onChange }: { className?: string; onChange?: (l: 'en' | 'id') => void }) {
  const { t, lang, setLang } = useLang();
  return (
    <span className={className} role="group" aria-label={t('pb.lang')}>
      {(['en', 'id'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => {
            setLang(l);
            onChange?.(l);
          }}
          aria-pressed={lang === l}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </span>
  );
}

export function PortalBar({
  current,
  nav,
  account,
  accountPanel,
  onLangChange,
  phoneNav,
}: {
  /** the site the visitor is on; leave out on the landing page, where no site pill is active */
  current?: PortalSite;
  /** called after the language is picked (the landing page re-renders its server text here) */
  onLangChange?: (l: 'en' | 'id') => void;
  /** account entry at the far right of the bar (desktop) and its version inside the phone menu */
  account?: React.ReactNode;
  accountPanel?: React.ReactNode;
  /** the site's local links (Home/Trending…, All maps/Galaxy) sitting on the same line */
  nav?: React.ReactNode;
  /** phones only: a compact second row with the site's most-used links (outside the hamburger) */
  phoneNav?: React.ReactNode;
}) {
  const { homeHref, hubHref, referenceHref } = usePortal();
  const config = useAppConfig();
  const { t } = useLang();
  const pathname = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  // transparent at the top of the page, a glass layer once the page has scrolled (like the RomM header)
  const [scrolled, setScrolled] = useState(false);
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';

  // phones: the second row (phoneNav) slides away while scrolling down and comes back on any scroll up or
  // near the top, so the sticky bar is 48px shorter while reading (Arka D3). It never hides while
  // focus is inside it or the menu is open. The CSS only acts on it at <=767px.
  const [rowHidden, setRowHidden] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  // Collapsing the row shrinks the sticky bar, so the page moves up 48px and the browser's scroll
  // anchoring answers with a scroll event of its own (upwards). Scroll events during the collapse
  // (0.22s) are not the visitor's, so they only move the reference point.
  const rowHiddenRef = useRef(false);
  const rowSettle = useRef(0);
  const rowToggle = useRef((h: boolean) => {
    if (h === rowHiddenRef.current) return;
    rowHiddenRef.current = h;
    rowSettle.current = performance.now() + 320;
    setRowHidden(h);
  });
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    let lastY = window.scrollY;
    const toggle = rowToggle.current;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      if (performance.now() < rowSettle.current) {
        lastY = y;
        return;
      }
      const dy = y - lastY;
      if (y <= 48) toggle(false);
      else if (dy > 6) {
        const focusInRow = !!rowRef.current?.contains(document.activeElement);
        if (!focusInRow && !openRef.current) toggle(true);
      } else if (dy < -6) toggle(false);
      // small jitters (momentum, address bar) do not move the reference point, so they never toggle the row
      if (Math.abs(dy) > 6 || y <= 48) lastY = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the menu on page change or when Escape is pressed
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const items: Array<{ key: string; href: string; label: React.ReactNode; site?: PortalSite; external?: boolean }> = [
    { key: 'reference', href: referenceHref('/'), site: 'reference', label: t('pb.reference') },
    {
      key: 'hub',
      href: hubHref('/'),
      site: 'hub',
      label: (
        <>
          <span className="pb-short">{t('pb.hubShort')}</span>
          <span className="pb-full">{t('pb.hub')}</span>
        </>
      ),
    },
    { key: 'streaming', href: streaming, label: t('pb.streaming'), external: true },
  ];

  return (
    <div
      className="pb-bar"
      data-open={open ? '' : undefined}
      data-scrolled={scrolled ? '' : undefined}
      data-row={phoneNav ? '' : undefined}
      data-row-hidden={phoneNav && rowHidden && !open ? '' : undefined}
    >
      <div className="pb-in">
        <a href={homeHref('/')} className="pb-logo" aria-label={t('pb.home')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-wordmark.png" alt="" width={87} height={24} className="pb-wordmark" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="" width={24} height={24} className="pb-mark" />
        </a>
        {current && <span className="pb-name">{current === 'hub' ? t('pb.hub') : t('pb.reference')}</span>}

        {nav}

        <nav className="pb-switch" aria-label={t('pb.switch')}>
          {items.map((it) => (
            <a
              key={it.key}
              href={it.href}
              aria-current={current && it.site === current ? 'page' : undefined}
              {...(it.external ? { target: '_blank', rel: 'noopener' } : {})}
            >
              {it.label}
              {it.external && (
                <>
                  {/* Streaming opens Jellyfin in a new tab: say so, visually and to screen readers */}
                  <svg className="pb-ext" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <path d="M3 1.5h5.5V7M8.5 1.5L1.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="pb-sr">{t('pb.newTab')}</span>
                </>
              )}
            </a>
          ))}
        </nav>

        <LangPills className="pb-lang" onChange={onLangChange} />

        <NotifyBell />

        {account}

        <button
          type="button"
          className="pb-burger"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={t('pb.menu')}
          onClick={() => setOpen((o) => !o)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            {open ? (
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>

      {phoneNav && (
        // focus moving into the row (Tab from the bar) brings it back first
        <div className="pb-row-wrap" ref={rowRef} onFocus={() => rowToggle.current(false)}>
          <div className="pb-row-in">{phoneNav}</div>
        </div>
      )}

      {open && (
        <>
          <button type="button" className="pb-scrim" aria-label={t('pb.close')} onClick={() => setOpen(false)} />
          <div className="pb-panel" id={menuId}>
            {nav}
            {accountPanel}
            <div className="pb-panel-foot">
              <LangPills className="pb-lang pb-lang--panel" onChange={onLangChange} />
              <a href={homeHref('/')} className="pb-home-link">
                {t('pb.home')}
              </a>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
