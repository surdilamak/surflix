/**
 * SiteBar (IA stage 2, S2-01/S2-02): the one bar for request.*, reference.* and the apex landing.
 *
 *  - Desktop (>=1024): logo · Home · Browse · Explore · My Surflix · search field · bell · account ·
 *    EN/ID · Watch ↗ (Secondary). Signed out, the account slot is [Sign in] (Secondary) and
 *    [Get access] (the bar's one accent, review N1).
 *  - Tablet (768-1023): logo · search icon · bell · account · EN/ID · Watch ↗; the four areas live in
 *    the bottom tabs, as on phones, so the bar never wraps.
 *  - Phone (<768): a 56px bar: logo · search icon · bell · Watch ↗. Signed out: [Sign in] [Get access]
 *    and no Watch. Account and language live in My Surflix → Settings & help (plan §9 item 12).
 *
 * Tab order follows the DOM: logo → nav → search → bell → account → EN/ID → Watch.
 * The active area is decided by the mounting layout (`area`), never by sniffing the host.
 * Links go through usePortal() (absolute in production); on the Hub itself they use next/link.
 * Search submits to Browse › Everything with the query (the results panel is T16, wave 3).
 * The bar is solid at the top and turns to glass once the page scrolls (the one glass exception).
 * Styles: components/site-bar.css (sb-*). The bell and its inbox reuse portal-bar.css (pb-bell, pb-inbox).
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useMyRequests } from '@/lib/hooks/use-my-requests';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { NotifyBell } from '@/components/notify-bell';
import { BottomTabs } from '@/components/bottom-tabs';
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
              <a role="menuitem" className="sb-pop-item" href={streaming} target="_blank" rel="noopener" onClick={() => setOpen(false)}>
                {t('viewer.signoutJellyfin')}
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

/** Search: an input from 1024px up; below that an icon that opens a full-width field over the bar. */
function BarSearch({ host }: { host: SiteHost }) {
  const { t } = useLang();
  const { hubHref } = usePortal();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const query = q.trim();
    const path = query ? `/browse?scope=all&q=${encodeURIComponent(query)}` : '/browse?scope=all';
    setOpen(false);
    if (host === 'hub') router.push(path);
    else window.location.assign(hubHref(path));
  }

  function close() {
    setOpen(false);
    iconRef.current?.focus();
  }

  return (
    <>
      <button
        ref={iconRef}
        type="button"
        className="sb-icon sb-search-icon"
        aria-label={t('pb.search')}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Search aria-hidden="true" />
      </button>
      <form role="search" className="sb-search" data-open={open ? '' : undefined} onSubmit={submit}>
        <label htmlFor={inputId} className="sb-sr">{t('pb.search')}</label>
        <Search className="sb-search-glyph" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={100}
          placeholder={t('pb.search.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && open && close()}
        />
        <button type="button" className="sb-icon sb-search-close" aria-label={t('pb.close')} onClick={close}>
          <X aria-hidden="true" />
        </button>
      </form>
    </>
  );
}

export function SiteBar({
  area,
  host,
  onLangChange,
}: {
  /** the area this page belongs to; leave out on the landing */
  area?: SiteArea;
  host: SiteHost;
  /** called after a language pick (the landing re-renders its server text) */
  onLangChange?: (l: 'en' | 'id') => void;
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const pathname = usePathname();
  const mine = useMyRequests(pathname);
  const [scrolled, setScrolled] = useState(false);
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  const status = viewer?.status ?? 'out';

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

          <BarSearch host={host} />

          <NotifyBell />

          {status === 'loading' && <span className="sb-wait" aria-hidden="true" />}
          {status === 'in' && <Account host={host} />}
          {status === 'out' && (
            <span className="sb-door">
              <button type="button" className="sb-btn sb-btn--secondary" onClick={() => viewer?.openLogin()}>
                {t('hub.nav.signIn')}
              </button>
              <AreaLink host={host} path="/me/settings#help" className="sb-btn sb-btn--primary">
                {t('access.link')}
              </AreaLink>
            </span>
          )}

          <LangSwitch onChange={onLangChange} />

          {watch}
        </div>
      </header>
      <BottomTabs area={area} host={host} open={mine.open} />
    </>
  );
}
