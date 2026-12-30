/**
 * SiteBar (IA stage 2, S2-01/S2-02): the one bar for request.*, reference.* and the apex landing.
 *
 *  - Desktop (>=1024): logo · Home · Browse · Explore · My Surflix · search field · bell · account ·
 *    EN/ID · Watch ↗ (Secondary). Signed out, the account slot is [Sign in] (Secondary) and
 *    [Get access] (the bar's one accent, review N1; it opens the Get access dialog), and there is no
 *    Watch ↗ on any width (no account = nothing to watch).
 *  - Tablet (768-1023): logo · search icon · bell · account · EN/ID · Watch ↗; the four areas live in
 *    the bottom tabs, as on phones, so the bar never wraps.
 *  - Phone (<768): a 56px bar: logo · search icon · bell · Watch ↗. Signed out: [Sign in] [Get access]
 *    and no Watch. Account and language live in My Surflix → Settings & help (plan §9 item 12).
 *
 * Tab order follows the DOM: skip link → logo → nav → search → bell → account → EN/ID → Watch.
 * The skip link ("Skip to content", QA m10) is the first focusable element and moves focus to the
 * element with id `skipTo` (default `content`). The bottom tabs are NOT rendered here: the layout
 * mounts <SiteTabs> after the page content and footer, so on phones the tabs come last in tab order.
 * The active area is decided by the mounting layout (`area`), never by sniffing the host.
 * Links go through usePortal() (absolute in production); on the Hub itself they use next/link.
 * Search: components/site-search.tsx (the results panel, T16).
 * The bar is solid at the top and turns to glass once the page scrolls (the one glass exception).
 * Styles: components/site-bar.css (sb-*). The bell and its inbox reuse portal-bar.css (pb-bell, pb-inbox).
 */
'use client';

import { clearLocalGuestData } from '@/lib/guest-local';
import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useMyRequests } from '@/lib/hooks/use-my-requests';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { NotifyBell } from '@/components/notify-bell';
import { BottomTabs } from '@/components/bottom-tabs';
import { GetAccessButton } from '@/components/get-access-dialog';
import { SiteSearch } from '@/components/site-search';
import { SkipLink } from '@/components/skip-link';
import { useOneDomain } from '@/components/one-domain-context';
import { SiteBarV3, SiteTabsV3 } from '@/components/site-bar-v3';
import { AREAS, AreaLink, type SiteArea, type SiteHost } from '@/components/site-links';
import './portal-bar.css';
import './site-bar.css';

export type { SiteArea, SiteHost } from '@/components/site-links';

function LangSwitch({ onChange }: { onChange?: (l: 'en' | 'id') => void }) {
  const { t, lang, setLang } = useLang();
  return (
    <span className="sb-lang" role="group" aria-label={t('pb.lang')}>
      {(['en', 'id'] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => {
            setLang(l);
            onChange?.(l);
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </span>
  );
}

/** Signed-in account: avatar + name, a level-1 popover with My Surflix, Help & contact and sign-out. */
function Account({ host }: { host: SiteHost }) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  if (!viewer || viewer.status !== 'in') return null;
  const name = viewer.name ?? '';
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="sb-account" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className="sb-account-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="sb-avatar" aria-hidden="true">{initial}</span>
        <span className="sb-account-name">{name}</span>
      </button>
      {open && (
        <div className="sb-pop" id={menuId} role="menu">
          <p className="sb-pop-who">{t('viewer.signedInAs', { name })}</p>
          <AreaLink host={host} path="/me" className="sb-pop-item" role="menuitem">
            {t('pb.nav.me')}
          </AreaLink>
          <AreaLink host={host} path="/me/settings#help" className="sb-pop-item" role="menuitem">
            {t('hub.me.help.title')}
          </AreaLink>
          {viewer.via === 'jellyfin' ? (
            <>
              <a role="menuitem" className="sb-pop-item" href={streaming} target="_blank" rel="noopener" onClick={() => { clearLocalGuestData(); setOpen(false); }}>
                {t('viewer.signout')}
                <ArrowUpRight className="sb-pop-out" aria-hidden="true" />
                <span className="sb-sr">{t('pb.newTab')}</span>
              </a>
              <p className="sb-pop-note">{t('viewer.viaJellyfin')}</p>
            </>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="sb-pop-item"
              onClick={() => {
                setOpen(false);
                viewer.logout();
              }}
            >
              {t('viewer.signout')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Bottom tabs (<1024px) with the open-request count. Mount it AFTER the page content and footer
 * (QA m10), so keyboard and screen-reader order reaches the page first; the tabs are fixed, so the
 * DOM position does not change where they show.
 */
export function SiteTabs({ area, host, onLangChange }: { area?: SiteArea; host: SiteHost; onLangChange?: (l: 'en' | 'id') => void }) {
  // ONE_DOMAIN: the IA v3 tabs (Home · Catalog · Explore · Account, with the Account sheet)
  if (useOneDomain()) return <SiteTabsV3 area={area} onLangChange={onLangChange} />;
  return <SiteTabsV2 area={area} host={host} />;
}

function SiteTabsV2({ area, host }: { area?: SiteArea; host: SiteHost }) {
  const pathname = usePathname();
  const mine = useMyRequests(pathname); // shared store, one request for the bar and the tabs
  return <BottomTabs area={area} host={host} open={mine.open} />;
}

type SiteBarProps = Parameters<typeof SiteBarV2>[0] & {
  /** v3 only: the signed-out Sign in kind (title page = 'secondary'); v2 ignores it */
  signIn?: 'primary' | 'secondary';
};

export function SiteBar({ signIn, ...props }: SiteBarProps) {
  // ONE_DOMAIN: the IA v3 bar (segmented nav, Sign in as the one accent, avatar menu). Flag off: v2 as it was.
  if (useOneDomain()) return <SiteBarV3 area={props.area} onLangChange={props.onLangChange} skipTo={props.skipTo} signIn={signIn} />;
  return <SiteBarV2 {...props} />;
}

function SiteBarV2({
  area,
  host,
  onLangChange,
  skipTo = 'content',
  quietAccess,
}: {
  /** the area this page belongs to; leave out on the landing */
  area?: SiteArea;
  host: SiteHost;
  /** called after a language pick (the landing re-renders its server text) */
  onLangChange?: (l: 'en' | 'id') => void;
  /** id of the element the skip link moves focus to */
  skipTo?: string;
  /**
   * ids of page elements holding their own Primary Get access (the landing hero door and the bottom
   * Get access band, review M5 / Q1, round 2 QA M1): while any of them is on screen the bar's Get
   * access is Secondary, so there is one accent per viewport.
   */
  quietAccess?: string | string[];
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const pathname = usePathname();
  const mine = useMyRequests(pathname);
  const [scrolled, setScrolled] = useState(false);
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  const status = viewer?.status ?? 'out';
  // starts quiet when a hero door is named: at load the hero is in view (no flash of two accents)
  const [heroDoorInView, setHeroDoorInView] = useState(!!quietAccess);

  const quietKey = Array.isArray(quietAccess) ? quietAccess.join(' ') : quietAccess || '';
  useEffect(() => {
    if (!quietKey || status !== 'out') return;
    const els = quietKey
      .split(' ')
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    if (!els.length || typeof IntersectionObserver === 'undefined') {
      setHeroDoorInView(false);
      return;
    }
    // quiet while ANY watched element is on screen; one entry per element, kept in a map
    const seen = new Map<Element, boolean>();
    // the sticky bar covers the top 56px, so a button under it counts as out of view
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e.isIntersecting);
        setHeroDoorInView([...seen.values()].some(Boolean));
      },
      { rootMargin: '-56px 0px 0px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [quietKey, status]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const watch = (
    <a className="sb-btn sb-btn--secondary sb-watch" href={streaming} target="_blank" rel="noopener" aria-label={t('pb.watch.aria')}>
      {t('nav.watch')}
      <ArrowUpRight aria-hidden="true" />
    </a>
  );

  return (
    <>
      <SkipLink to={skipTo} />
      <header className="sb-bar" data-scrolled={scrolled ? '' : undefined} data-viewer={status}>
        <div className="sb-in">
          <AreaLink host={host} path="/" className="sb-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-wordmark.png" alt="Surflix" width={87} height={24} className="sb-wordmark" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="Surflix" width={24} height={24} className="sb-mark" />
          </AreaLink>

          <nav className="sb-nav" aria-label={t('pb.tabs')}>
            {AREAS.map((a) => (
              <AreaLink key={a.area} host={host} path={a.path} current={area === a.area}>
                {t(a.key)}
                {a.area === 'me' && mine.open > 0 && (
                  <>
                    <span className="sb-count" aria-hidden="true">{mine.open > 99 ? '99+' : mine.open}</span>
                    <span className="sb-sr">{t('hub.nav.openCount', { n: mine.open })}</span>
                  </>
                )}
              </AreaLink>
            ))}
          </nav>

          <span className="sb-gap" />

          <SiteSearch host={host} />

          <NotifyBell />

          {status === 'loading' && <span className="sb-wait" aria-hidden="true" />}
          {status === 'in' && <Account host={host} />}
          {status === 'out' && (
            <span className="sb-door">
              <button type="button" className="sb-btn sb-btn--secondary" onClick={() => viewer?.openLogin()}>
                {t('hub.nav.signIn')}
              </button>
              <GetAccessButton className={`sb-btn sb-btn--door ${heroDoorInView ? 'sb-btn--secondary' : 'sb-btn--primary'}`} />
            </span>
          )}

          <LangSwitch onChange={onLangChange} />

          {/* no account = nothing to watch: Watch ↗ only when signed in (Kirana, wave 2 review) */}
          {status === 'in' && watch}
        </div>
      </header>
    </>
  );
}
