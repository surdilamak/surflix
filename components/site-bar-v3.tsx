/**
 * SiteBar v3 + tabs + Account sheet (IA v3, ONE_DOMAIN only; Figma 126:1203, 128:5228, 127:502, 127:8,
 * 127:204, 134:3600, 134:3768, board 130:869). Mounted through SiteBar / SiteTabs in site-bar.tsx, so
 * every page (Hub, Explore, the signed-out Home) gets it from the same call.
 *
 * Desktop (>=1024): Logo · segmented pill [Home | Catalog | Explore] · search field · spacer · right slot.
 *   Signed out: Sign in (Primary, the bar's one accent; no Get access in the bar). No EN/ID in the bar
 *   (IA-V3 §10.9 item 4): signed out it is in the footer (>=1024) and the Account sheet (<1024). A page that holds
 *   its own Primary Sign in passes `signIn="secondary"` (the title page, state "Signed out (title page)",
 *   Figma 156:6194 / phone 128:5228), so there is one accent per screen. Phone and desktop share the button.
 *   Signed in: bell · Watch ↗ (Secondary, Jellyfin home) · avatar with chevron and the unseen-Ready dot;
 *   Language is a row in the avatar menu (127:8), as in the phone sheet.
 *   The accent is static per route: no scroll observer (IA-V3 §10.8, spec 136:6175).
 * Active=None: a path that belongs to no area (`area` undefined, e.g. /title/...) marks no pill segment and
 *   no tab with aria-current (Figma 156:6148 / 156:6173, tabs 156:6240 / 156:6263).
 * Tablet (768-1023): the nav lives in the bottom tabs; Language is in the Account sheet, as on phones.
 * Phone (<768): logo · spacer · search icon · Sign in (out) or bell · Watch ↗ (in). Language is in the
 *   Account sheet. Tabs: Home · Catalog · Explore · Account (a button that toggles the sheet).
 *
 * Avatar menu: ARIA menu button. Enter/Space/ArrowDown opens on the first item, ArrowUp on the last;
 * arrows, Home and End move; Escape closes and returns focus to the avatar; Tab closes. The Language row
 * is a group of two menuitemradio (EN, ID) in the same arrow order; picking one keeps the menu open.
 * Account sheet: sits above the tabs (the Account tab toggles it, review F14), a scrim covers the page
 * above the tabs; focus moves into it and is kept there, Escape closes and returns focus to the tab.
 * Counts: "{n} open · {r} ready" (zero parts hidden) from GET /api/me/summary; the dot = unseenReady > 0.
 * Styles: site-bar.css (sb3-*), on top of the shared sb-* tokens.
 */
'use client';

import { clearLocalGuestData } from '@/lib/guest-local';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Globe,
  House,
  Inbox,
  Info,
  LibraryBig,
  LogOut,
  Settings,
  Star,
  User,
  X,
} from 'lucide-react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { WATCH_HOME_URL } from '@/lib/jellyfin';
import { markReadySeen, useAccountSummary, type AccountSummary } from '@/lib/hooks/use-account-summary';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { useLandingCinema, useSessionHint } from '@/components/landing-flag-context';
import { NotifyBell } from '@/components/notify-bell';
import { GetAccessButton } from '@/components/get-access-dialog';
import { SiteSearch } from '@/components/site-search';
import { SkipLink } from '@/components/skip-link';
import { AREAS_V3, type SiteArea } from '@/components/site-links';
import './portal-bar.css';
import './site-bar.css';
import './site-bar-float.css';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** "2 open · 1 ready"; zero parts are hidden, both zero = '' (copy deck D3) */
export function countLine(s: AccountSummary, t: T): string {
  return [s.open ? t('pb.acct.open', { n: s.open }) : '', s.ready ? t('pb.acct.ready', { n: s.ready }) : '']
    .filter(Boolean)
    .join(' · ');
}

export function LangToggle({
  onChange,
  className = '',
  menu = false,
}: {
  onChange?: (l: 'en' | 'id') => void;
  className?: string;
  /** inside the avatar menu: two menuitemradio reached by the menu's arrow keys (roving, tabIndex -1) */
  menu?: boolean;
}) {
  const { t, lang, setLang } = useLang();
  return (
    <span className={`sb3-lang ${className}`} role="group" aria-label={t('pb.lang')}>
      {(['en', 'id'] as const).map((l) => (
        <button
          key={l}
          type="button"
          {...(menu ? { role: 'menuitemradio', 'aria-checked': lang === l, tabIndex: -1 } : { 'aria-pressed': lang === l })}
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

/** The menu rows shared by the desktop popover and the phone sheet (127:8, 127:204). */
function useAccountRows() {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  return { t, viewer, streaming };
}

function AvatarMenu({ summary, onLangChange }: { summary: AccountSummary; onLangChange?: (l: 'en' | 'id') => void }) {
  const { t, viewer, streaming } = useAccountRows();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'first' | 'last' | null>(null);
  const menuId = useId();

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? []);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const list = items();
    if (focusOnOpen.current === 'last') list[list.length - 1]?.focus();
    else if (focusOnOpen.current === 'first') list[0]?.focus();
    focusOnOpen.current = null;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!viewer || viewer.status !== 'in') return null;
  const name = viewer.name ?? '';
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  const dot = summary.unseenReady > 0;
  const count = countLine(summary, t);

  function onButtonKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusOnOpen.current = e.key === 'ArrowUp' ? 'last' : 'first';
      if (open) {
        const list = items();
        (e.key === 'ArrowUp' ? list[list.length - 1] : list[0])?.focus();
        focusOnOpen.current = null;
      } else setOpen(true);
    }
  }

  function onMenuKey(e: React.KeyboardEvent) {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => {
      e.preventDefault();
      list[(n + list.length) % list.length]?.focus();
    };
    if (e.key === 'ArrowDown') move(i + 1);
    else if (e.key === 'ArrowUp') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(list.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') setOpen(false);
  }

  const item = (href: string, Icon: typeof Inbox, label: string, meta?: string) => (
    <Link role="menuitem" tabIndex={-1} className="sb3-item" href={href} onClick={() => setOpen(false)}>
      <Icon aria-hidden="true" />
      <span className="sb3-item-label">{label}</span>
      {meta && <span className="sb3-item-meta">{meta}</span>}
    </Link>
  );

  return (
    <div className="sb3-account" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className="sb3-avatar-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t(dot ? 'pb.avatar.aria.ready' : 'pb.avatar.aria', { name })}
        onClick={() => {
          focusOnOpen.current = open ? null : 'first';
          setOpen((o) => !o);
        }}
        onKeyDown={onButtonKey}
      >
        <span className="sb3-avatar" aria-hidden="true">
          {initial}
          {dot && <span className="sb3-dot" />}
        </span>
        {open ? <ChevronUp className="sb3-chev" aria-hidden="true" /> : <ChevronDown className="sb3-chev" aria-hidden="true" />}
      </button>
      {open && (
        <div className="sb3-menu" id={menuId} role="menu" aria-label={t('pb.acct.title')} ref={menuRef} onKeyDown={onMenuKey}>
          <p className="sb3-who">
            {t('pb.acct.signedInAs')} <strong>{name}</strong>
          </p>
          <div className="sb3-group">
            {item('/me/requests', Inbox, t('pb.acct.requests'), count)}
            {item('/me/following', Star, t('pb.acct.following'))}
            {item('/me/watch-later', Clock, t('hub.me.section.later'))}
          </div>
          <div className="sb3-group">
            {item('/me/settings', Settings, t('pb.acct.settings'))}
            {/* Language (127:8): the same row as the phone sheet, between settings and help */}
            <div className="sb3-item sb3-item--static" role="none">
              <Globe aria-hidden="true" />
              <span className="sb3-item-label" aria-hidden="true">{t('pb.lang')}</span>
              <LangToggle onChange={onLangChange} menu />
            </div>
            {item('/me/settings#help', Info, t('hub.me.help.title'))}
          </div>
          <div className="sb3-group">
            {viewer.via === 'jellyfin' ? (
              <a role="menuitem" tabIndex={-1} className="sb3-item" href={streaming} target="_blank" rel="noopener" onClick={() => { clearLocalGuestData(); setOpen(false); }}>
                <LogOut aria-hidden="true" />
                <span className="sb3-item-label">{t('viewer.signoutJellyfin')}</span>
                <ArrowUpRight className="sb3-item-out" aria-hidden="true" />
                <span className="sb-sr">{t('pb.newTab')}</span>
              </a>
            ) : (
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="sb3-item"
                onClick={() => {
                  close(true);
                  viewer.logout();
                }}
              >
                <LogOut aria-hidden="true" />
                <span className="sb3-item-label">{t('viewer.signout')}</span>
              </button>
            )}
            {viewer.via === 'jellyfin' && <p className="sb3-note">{t('viewer.viaJellyfin')}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteBarV3({
  area,
  onLangChange,
  skipTo = 'content',
  signIn = 'primary',
  look = 'default',
}: {
  area?: SiteArea;
  onLangChange?: (l: 'en' | 'id') => void;
  skipTo?: string;
  /** signed out: the bar's Sign in kind; 'secondary' where the page holds its own Primary Sign in */
  signIn?: 'primary' | 'secondary';
  /** 'float': the cinematic landing's glass capsules (site-bar-float.css); only `/`, signed out, flag on */
  look?: 'default' | 'float';
}) {
  const pathname = usePathname();
  // The cinematic flag (ONE_DOMAIN + landingCinema()) puts the float look on every page that renders this bar
  // (float-bar-sitewide brief): the landing keeps its own state machine, a title page floats over its hero, every
  // other page starts glass with a spacer under the fixed bar. Flag off: the default bar, unchanged.
  const cine = useLandingCinema();
  if (look === 'float') return <FloatBar area={area} skipTo={skipTo} mode="landing" onLangChange={onLangChange} />;
  if (cine) return <FloatBar area={area} skipTo={skipTo} mode={pathname.startsWith('/title/') ? 'hero' : 'flat'} onLangChange={onLangChange} />;
  return <DefaultBar area={area} onLangChange={onLangChange} skipTo={skipTo} signIn={signIn} />;
}

/** opening the requests list counts as seeing every ready request (clears the dot); both bar looks */
function useMarkReadySeenOnRequests(status: string, pathname: string, summary: AccountSummary) {
  useEffect(() => {
    if (status === 'in' && pathname === '/me/requests' && summary.unseenReady > 0) markReadySeen({ all: true });
  }, [status, pathname, summary.unseenReady]);
}

function DefaultBar({
  area,
  onLangChange,
  skipTo,
  signIn,
}: {
  area?: SiteArea;
  onLangChange?: (l: 'en' | 'id') => void;
  skipTo: string;
  signIn: 'primary' | 'secondary';
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const pathname = usePathname();
  const summary = useAccountSummary(pathname);
  const status = viewer?.status ?? 'out';
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  // Watch ↗ through /api/watch?to=home (signed in to Jellyfin web) when the Play handoff is on; new tab either way
  const watchHome = config?.playHandoff ? WATCH_HOME_URL : streaming;
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useMarkReadySeenOnRequests(status, pathname, summary);

  return (
    <>
      <SkipLink to={skipTo} />
      <header className="sb-bar sb3" data-scrolled={scrolled ? '' : undefined} data-viewer={status}>
        <div className="sb-in">
          <Link href="/" className="sb-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-wordmark.png" alt="Surflix" width={87} height={24} className="sb-wordmark" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="Surflix" width={24} height={24} className="sb-mark" />
          </Link>

          <NavPill area={area} />

          {/* phones and tablets: the spacer sits before search; desktop: after it (search keeps one place) */}
          <span className="sb-gap sb3-gap-small" />
          <SiteSearch host="hub" />
          <span className="sb-gap sb3-gap-wide" />

          {status === 'in' && <NotifyBell />}
          {status === 'in' && (
            <a className="sb-btn sb-btn--secondary sb3-watch" href={watchHome} target="_blank" rel="noopener" aria-label={t('pb.watch.aria')}>
              {t('nav.watch')}
              <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {status === 'loading' && <span className="sb-wait" aria-hidden="true" />}
          {status === 'in' && <AvatarMenu summary={summary} onLangChange={onLangChange} />}
          {status === 'out' && (
            <button type="button" className={`sb-btn sb-btn--${signIn} sb3-signin`} data-kind={signIn} onClick={() => viewer?.openLogin()}>
              {t('hub.nav.signIn')}
            </button>
          )}
        </div>
      </header>
    </>
  );
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The segmented nav with ONE shared active pill (landing-cinematic PLAN §2.1, INDEX v1.3 §3 "Sliding pill"), on
 * every look. The pill is a single element under the items, moved by translateX + width on --dur-slide
 * --ease-spring (0ms under reduced motion, so it jumps); the labels crossfade at the same time.
 *  - Before it is measured (SSR, JS off, a hidden nav) the active item draws its own pill (site-bar.css), so the
 *    bar never renders without an active state. Once measured, `data-ind` hands the pill to the indicator.
 *  - Measured with getBoundingClientRect (fractional) and held with `left` at rest, so it paints exactly the item's
 *    own pill (a fractional translateX anti-aliases differently). A slide is FLIP: `left` stays, transform moves.
 *  - A click moves it at once (optimistic), then the route's `area` confirms it. Resizes, font loads and a
 *    language change re-measure without animating; so does a move from "no active item" (/title/...).
 * Float look: the items carry `data-label` for a hidden 600-weight copy that reserves the bold width.
 */
function NavPill({ area, float = false }: { area?: SiteArea; float?: boolean }) {
  const { t, lang } = useLang();
  const [cur, setCur] = useState<SiteArea | undefined>(area);
  // The click is optimistic; the route confirms it. Re-sync on every pathname too, and on Back/Forward, so an
  // aborted or cancelled navigation does not leave the pill on the clicked item (review N1).
  const pathname = usePathname();
  const areaRef = useRef(area);
  areaRef.current = area;
  useEffect(() => setCur(area), [area, pathname]);
  useEffect(() => {
    const resync = () => setCur(areaRef.current);
    window.addEventListener('popstate', resync);
    return () => window.removeEventListener('popstate', resync);
  }, []);
  const navRef = useRef<HTMLElement>(null);
  // x/w = target box; base = where `left` holds it. At rest base === x (no transform: it paints exactly like the
  // segment's own pill). Sliding = FLIP: left stays at the old spot and transform carries the difference.
  const [ind, setInd] = useState<{ x: number; w: number; base: number; anim: boolean } | null>(null);

  const measure = useCallback(
    (anim: boolean) => {
      const nav = navRef.current;
      const el = cur ? nav?.querySelector<HTMLElement>(`[data-area="${cur}"]`) : null;
      if (!nav || !el) return setInd(null);
      const nr = nav.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (!r.width) return setInd(null);
      const x = r.left - nr.left - nav.clientLeft;
      setInd((prev) => {
        if (prev && Math.abs(prev.x - x) < 0.01 && Math.abs(prev.w - r.width) < 0.01) return prev;
        // reduced motion: jump (no transform left behind, since a 0ms transition fires no transitionend)
        const slide = anim && !!prev && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        return { x, w: r.width, base: slide ? prev.base : x, anim: slide };
      });
    },
    [cur]
  );

  // the active item changed: slide (when there was a pill to slide from)
  useIsoLayoutEffect(() => measure(true), [measure]);
  // size changes (breakpoint, font load, EN/ID): move without animating
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(nav);
    document.fonts?.ready.then(() => measure(false));
    return () => ro.disconnect();
  }, [measure, lang]);

  return (
    <nav ref={navRef} className="sb3-nav" aria-label={t('pb.tabs')} data-ind={ind ? (ind.anim ? 'anim' : 'still') : undefined}>
      <span
        className="sb3-ind"
        aria-hidden="true"
        style={ind ? { left: ind.base, transform: ind.x === ind.base ? undefined : `translateX(${ind.x - ind.base}px)`, width: ind.w } : undefined}
        onTransitionEnd={(e) => {
          // transform ends a slide; width alone ends a width-only change (same x, no transform), review N2
          if (e.propertyName !== 'transform' && e.propertyName !== 'width') return;
          setInd((s) => {
            if (!s || !s.anim) return s;
            if (e.propertyName === 'width' && s.x !== s.base) return s; // the transform's own end clears it
            return { ...s, base: s.x, anim: false };
          });
        }}
      />
      {AREAS_V3.map((a) => (
        <Link
          key={a.area}
          href={a.path}
          className="sb3-seg"
          data-area={a.area}
          data-label={float ? t(a.key) : undefined}
          aria-current={cur === a.area ? 'page' : undefined}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            setCur(a.area);
          }}
        >
          {t(a.key)}
        </Link>
      ))}
    </nav>
  );
}

/** Progressive top blur layers behind the logo and Sign in when scrolled (4 = 3/8/14/24px; 2 = 8/24px for weak Android, A1). */
const BLUR_LAYERS: 2 | 4 = 4;

/**
 * The float look (INDEX v1.3 §3): fixed, 72px (56px on phones), no band: logo · [nav capsule + search] centred on the
 * viewport · right side. Three modes:
 *  - `landing` (signed-out `/`, chosen by GuestShell): transparent over the hero, Get access (>=768, after the hero),
 *    Sign in (secondary capsule) even while the viewer check loads (A1 F5). 768-1023 has the nav in the bar and no tabs.
 *  - `hero` (/title/*, flag on): transparent over the title backdrop (title-page.css pulls the hero up under the bar),
 *    glass once scrolled. A title without a backdrop (`.tp-hero--art` absent: plain hero, 404, loading) starts glass.
 *  - `flat` (every other page, flag on): glass from the first paint, a spacer under the fixed bar keeps the content
 *    where it was. 768-1023 keeps the bottom tabs and the Account sheet (language, account), so the nav capsule
 *    shows from 1024 there, as on the default bar.
 * Not landing: signed in = bell · Watch ↗ · avatar menu (>=1024), all glass capsules. While the viewer check loads, the
 *   server's session-cookie hint (useSessionHint) draws Sign in or the signed-in slot, so nothing shifts at hydration.
 *  - Scrolled (glass tint 40% -> 55% + the progressive top blur): two IntersectionObserver sentinels, on at
 *    scrollY >= 24 and off below 8 (§2.4 item 2). No scroll listener.
 *  - Get access: in once `[data-lp-hero]` has left the view (behind the bar counts as left), out again when the
 *    hero comes back or `[data-lp-final]` is in view (one accent per view). Its width is always reserved.
 *  - Input modality on the header (`data-modality`): the search field matches :focus-visible even on a click,
 *    so its light ring shows only after keyboard use; pointer focus is the subtle glass change only.
 */
function FloatBar({
  area,
  skipTo,
  mode,
  onLangChange,
}: {
  area?: SiteArea;
  skipTo: string;
  mode: 'landing' | 'hero' | 'flat';
  onLangChange?: (l: 'en' | 'id') => void;
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const pathname = usePathname();
  const summary = useAccountSummary(pathname);
  const status = viewer?.status ?? 'out';
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  const watchHome = config?.playHandoff ? WATCH_HOME_URL : streaming;
  // while the viewer check loads, the server's session-cookie hint picks the slot, so the bar does not shift
  const session = useSessionHint();
  const pending = status === 'loading';
  const asIn = status === 'in' || (pending && session);
  const asOut = status === 'out' || (pending && !session);
  const [scrolled, setScrolled] = useState(false);
  const [cta, setCta] = useState(false);
  // hero mode: is there a backdrop under the bar? Assumed yes for the first paint; re-checked as the page streams in
  const [art, setArt] = useState(true);
  const headerRef = useRef<HTMLElement>(null);
  const s8 = useRef<HTMLDivElement>(null);
  const s24 = useRef<HTMLDivElement>(null);

  useMarkReadySeenOnRequests(status, pathname, summary);

  useEffect(() => {
    const a = s24.current;
    const b = s8.current;
    if (!a || !b) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === a && !e.isIntersecting && e.boundingClientRect.top < 0) setScrolled(true);
        if (e.target === b && e.isIntersecting) setScrolled(false);
      }
    });
    io.observe(a);
    io.observe(b);
    return () => io.disconnect();
  }, []);

  useIsoLayoutEffect(() => {
    if (mode !== 'hero') return;
    const check = () => setArt(!!document.querySelector('.tp-hero--art'));
    check();
    // the title page streams (loading skeleton -> hero, or an error page): follow it without polling
    const mo = new MutationObserver(check);
    const root = document.getElementById(skipTo) ?? document.body;
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [mode, pathname, skipTo]);

  useEffect(() => {
    if (mode !== 'landing') return setCta(false);
    const hero = document.querySelector('[data-lp-hero]');
    const final = document.querySelector('[data-lp-final]');
    if (!hero) return setCta(false);
    const barH = headerRef.current?.offsetHeight ?? 72;
    let heroOut = false;
    let finalIn = false;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.target === hero) heroOut = !e.isIntersecting && e.boundingClientRect.top < 0;
          if (e.target === final) finalIn = e.isIntersecting;
        }
        setCta(heroOut && !finalIn);
      },
      { rootMargin: `-${barH}px 0px 0px 0px` }
    );
    io.observe(hero);
    if (final) io.observe(final);
    return () => io.disconnect();
  }, [pathname, mode]);

  useEffect(() => {
    const h = headerRef.current;
    if (!h) return;
    const kb = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') h.dataset.modality = 'keyboard';
    };
    const pt = () => (h.dataset.modality = 'pointer');
    window.addEventListener('keydown', kb, true);
    window.addEventListener('pointerdown', pt, true);
    return () => {
      window.removeEventListener('keydown', kb, true);
      window.removeEventListener('pointerdown', pt, true);
    };
  }, []);

  // flat pages (and a title without art) never show a transparent bar over flat content
  const glass = scrolled || mode === 'flat' || (mode === 'hero' && !art);
  const landing = mode === 'landing';

  return (
    <>
      <SkipLink to={skipTo} />
      <div ref={s8} className="sb3f-sentinel" style={{ top: 6 }} aria-hidden="true" />
      <div ref={s24} className="sb3f-sentinel" style={{ top: 22 }} aria-hidden="true" />
      <div className={`sb3f-topfade sb3f-topfade--${BLUR_LAYERS}`} data-on={glass ? '' : undefined} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <header
        ref={headerRef}
        className="sb-bar sb3 sb3f"
        data-look="float"
        data-mode={mode}
        data-scrolled={glass ? '' : undefined}
        data-viewer={status}
      >
        <div className="sb-in">
          <Link href="/" className="sb-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-wordmark.png" alt="Surflix" width={87} height={24} className="sb-wordmark" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="Surflix" width={24} height={24} className="sb-mark" />
          </Link>
          <div className="sb3f-group">
            <NavPill area={area} float />
            <SiteSearch host="hub" />
          </div>
          <span className="sb-gap sb3f-gap" />
          {landing && (
            <span className="sb3f-cta" data-show={cta ? '' : undefined}>
              <GetAccessButton className="sb-btn sb-btn--primary sb3f-access" />
            </span>
          )}
          {!landing && status === 'in' && <NotifyBell />}
          {/* the bell's place while the check loads (the bell needs the viewer); Watch below is drawn already */}
          {!landing && pending && session && <span className="sb-wait" aria-hidden="true" />}
          {!landing && asIn && (
            <a className="sb-btn sb-btn--secondary sb3-watch sb3f-watch" href={watchHome} target="_blank" rel="noopener" aria-label={t('pb.watch.aria')}>
              <span className="sb3f-watch-word">{t('nav.watch')}</span>
              <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {!landing && status === 'in' && <AvatarMenu summary={summary} onLangChange={onLangChange} />}
          {/* and the avatar's (>=1024), so Watch does not move when the menu button arrives */}
          {!landing && pending && session && <span className="sb-wait sb3f-wait-avatar" aria-hidden="true" />}
          {/* landing: Sign in while loading too: this bar only renders there when the server hint already says signed
              out, and a 44px placeholder swapped for the wider button shifted the phone search icon at hydration (A1 F5) */}
          {(landing ? status !== 'in' : asOut) && (
            <button type="button" className="sb-btn sb-btn--secondary sb3-signin sb3f-signin" data-kind="secondary" onClick={() => viewer?.openLogin()}>
              {t('hub.nav.signIn')}
            </button>
          )}
        </div>
      </header>
      {/* the fixed bar's place in the flow (not on the landing, whose hero sits under the bar) */}
      {!landing && <div className="sb3f-spacer" aria-hidden="true" />}
    </>
  );
}

const TAB_ICONS = { home: House, browse: LibraryBig, explore: Compass } as const;

/** Phone Account sheet (127:204): signed out = what an account is for + Get access / Sign in; signed in = the menu. */
function AccountSheet({
  open,
  onClose,
  summary,
  onLangChange,
  returnTo,
}: {
  open: boolean;
  onClose: (refocus: boolean) => void;
  summary: AccountSummary;
  onLangChange?: (l: 'en' | 'id') => void;
  returnTo: React.RefObject<HTMLButtonElement | null>;
}) {
  const { t, viewer, streaming } = useAccountRows();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    el?.querySelector<HTMLElement>('button, a, [tabindex="0"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      // a dialog opened from the sheet (Get access, sign-in) owns the keyboard until it closes (QA m3)
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(true);
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      // keep focus inside the sheet and its tab (the tab toggles the sheet, so it stays reachable)
      const nodes = [
        ...Array.from(el.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')),
        ...(returnTo.current ? [returnTo.current] : []),
      ];
      const i = nodes.indexOf(document.activeElement as HTMLElement);
      if (i === -1) return;
      const next = e.shiftKey ? (i - 1 + nodes.length) % nodes.length : (i + 1) % nodes.length;
      e.preventDefault();
      nodes[next]?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, returnTo]);

  if (!open || !viewer) return null;
  const signedIn = viewer.status === 'in';
  const name = viewer.name ?? '';
  const row = (href: string, Icon: typeof Inbox, label: string, meta?: string) => (
    <Link className="sb3-item" href={href} onClick={() => onClose(false)}>
      <Icon aria-hidden="true" />
      <span className="sb3-item-label">{label}</span>
      {meta && <span className="sb3-item-meta">{meta}</span>}
    </Link>
  );
  const lang = (
    <div className="sb3-item sb3-item--static">
      <Globe aria-hidden="true" />
      <span className="sb3-item-label">{t('pb.lang')}</span>
      <LangToggle onChange={onLangChange} />
    </div>
  );

  return (
    <>
      <div className="sb3-scrim" aria-hidden="true" onClick={() => onClose(false)} />
      <div ref={ref} className="sb3-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span className="sb3-handle" aria-hidden="true" />
        <div className="sb3-sheet-head">
          {signedIn ? (
            <h2 id={titleId} className="sb3-sheet-who">
              <span>{t('pb.acct.signedInAs')}</span> {name}
            </h2>
          ) : (
            <h2 id={titleId} className="sb3-sheet-title">{t('pb.acct.title')}</h2>
          )}
          <button type="button" className="sb3-close" aria-label={t('access.close')} onClick={() => onClose(true)}>
            <X aria-hidden="true" />
          </button>
        </div>
        {signedIn ? (
          <>
            <div className="sb3-group">
              {row('/me/requests', Inbox, t('pb.acct.requests'), countLine(summary, t))}
              {row('/me/following', Star, t('pb.acct.following'))}
              {row('/me/watch-later', Clock, t('hub.me.section.later'))}
            </div>
            <div className="sb3-group">
              {row('/me/settings', Settings, t('pb.acct.settings'))}
              {lang}
              {row('/me/settings#help', Info, t('hub.me.help.title'))}
            </div>
            <div className="sb3-group">
              {viewer.via === 'jellyfin' ? (
                <>
                  <a className="sb3-item" href={streaming} target="_blank" rel="noopener" onClick={clearLocalGuestData}>
                    <LogOut aria-hidden="true" />
                    <span className="sb3-item-label">{t('viewer.signoutJellyfin')}</span>
                    <ArrowUpRight className="sb3-item-out" aria-hidden="true" />
                    <span className="sb-sr">{t('pb.newTab')}</span>
                  </a>
                  <p className="sb3-note">{t('viewer.viaJellyfin')}</p>
                </>
              ) : (
                <button
                  type="button"
                  className="sb3-item"
                  onClick={() => {
                    onClose(true);
                    viewer.logout();
                  }}
                >
                  <LogOut aria-hidden="true" />
                  <span className="sb3-item-label">{t('viewer.signout')}</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="sb3-sheet-note">{t('pb.acct.note')}</p>
            <GetAccessButton className="sb3-wide sb3-wide--primary" />
            <button
              type="button"
              className="sb3-wide sb3-wide--secondary"
              onClick={() => {
                onClose(false);
                viewer.openLogin();
              }}
            >
              {t('hub.nav.signIn')}
            </button>
            <p className="sb3-sheet-note">{t('pb.acct.already')}</p>
            {lang}
            {row('/help', Info, t('hub.me.help.title'))}
          </>
        )}
      </div>
    </>
  );
}

/**
 * Bottom tabs v3 (<1024px): Home · Catalog · Explore are links; Account is a button that opens the sheet.
 * The current area stays accent while the sheet is open; the Account tab shows a raised pill then (S2).
 */
export function SiteTabsV3({ area, onLangChange }: { area?: SiteArea; onLangChange?: (l: 'en' | 'id') => void }) {
  const { t } = useLang();
  const pathname = usePathname();
  const summary = useAccountSummary(pathname);
  const [open, setOpen] = useState(false);
  const accountRef = useRef<HTMLButtonElement>(null);
  const dot = summary.unseenReady > 0;

  // a navigation closes the sheet
  useEffect(() => setOpen(false), [pathname]);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) accountRef.current?.focus();
  }, []);

  return (
    <>
      <AccountSheet open={open} onClose={close} summary={summary} onLangChange={onLangChange} returnTo={accountRef} />
      <nav className="sb-tabs sb3-tabs" aria-label={t('pb.tabs')}>
        {AREAS_V3.map((a) => {
          const Icon = TAB_ICONS[a.area];
          return (
            <Link key={a.area} href={a.path} className="sb-tab" aria-current={area === a.area ? 'page' : undefined}>
              <span className="sb-tab-icon">
                <Icon aria-hidden="true" />
              </span>
              <span className="sb-tab-word">{t(a.key)}</span>
            </Link>
          );
        })}
        <button
          ref={accountRef}
          type="button"
          className="sb-tab sb3-tab-account"
          aria-expanded={open}
          aria-haspopup="dialog"
          data-current={area === 'me' ? '' : undefined}
          aria-label={dot ? t('pb.tab.account.ready') : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="sb-tab-icon">
            <User aria-hidden="true" />
            {dot && <span className="sb3-dot sb3-dot--tab" aria-hidden="true" />}
          </span>
          <span className="sb-tab-word">{t('pb.tab.account')}</span>
        </button>
      </nav>
    </>
  );
}
