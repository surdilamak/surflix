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
import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
import { markReadySeen, useAccountSummary, type AccountSummary } from '@/lib/hooks/use-account-summary';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { NotifyBell } from '@/components/notify-bell';
import { GetAccessButton } from '@/components/get-access-dialog';
import { SiteSearch } from '@/components/site-search';
import { SkipLink } from '@/components/skip-link';
import { AREAS_V3, type SiteArea } from '@/components/site-links';
import './portal-bar.css';
import './site-bar.css';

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
}: {
  area?: SiteArea;
  onLangChange?: (l: 'en' | 'id') => void;
  skipTo?: string;
  /** signed out: the bar's Sign in kind; 'secondary' where the page holds its own Primary Sign in */
  signIn?: 'primary' | 'secondary';
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const pathname = usePathname();
  const summary = useAccountSummary(pathname);
  const status = viewer?.status ?? 'out';
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // opening the requests list counts as seeing every ready request (clears the dot)
  useEffect(() => {
    if (status === 'in' && pathname === '/me/requests' && summary.unseenReady > 0) markReadySeen({ all: true });
  }, [status, pathname, summary.unseenReady]);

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

          <nav className="sb3-nav" aria-label={t('pb.tabs')}>
            {AREAS_V3.map((a) => (
              <Link key={a.area} href={a.path} className="sb3-seg" aria-current={area === a.area ? 'page' : undefined}>
                {t(a.key)}
              </Link>
            ))}
          </nav>

          {/* phones and tablets: the spacer sits before search; desktop: after it (search keeps one place) */}
          <span className="sb-gap sb3-gap-small" />
          <SiteSearch host="hub" />
          <span className="sb-gap sb3-gap-wide" />

          {status === 'in' && <NotifyBell />}
          {status === 'in' && (
            <a className="sb-btn sb-btn--secondary sb3-watch" href={streaming} target="_blank" rel="noopener" aria-label={t('pb.watch.aria')}>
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
