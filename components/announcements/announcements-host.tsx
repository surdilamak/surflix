/**
 * Where and when the guest site shows an announcement (ADMIN-DIRECTION §4.1-4.2). The server layout reads the active
 * items once (lib/announcements-slot.ts) and passes them in, so the banner is in the HTML. With nothing active the
 * layouts pass nothing and none of this renders (flag-off and no-announcement markup stay as they were).
 *
 *  - <AnnouncementBannerSlot>: right after the site bar. In the flow on app pages; floating with the bar's glass
 *    over a hero (the cinematic landing, a title page with the float bar). Not on /verify or Galaxy (a full-height
 *    stage sized to the screen).
 *  - <AnnouncementModalHost>: the pop-up, once per key (dismissal cookie) and at most once per browser session,
 *    1.5 s after the page settled, tab visible, nothing else open, not mid-scroll, not while typing, not on a title
 *    page opened to play. On the signed-out landing it waits for the first hero crossfade (owner, 2027-01-01).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { PublicAnnouncement, Lang } from '@/lib/announcements';
import { useLang } from '@/components/connections/lang-provider';
import { readDismissed, dismissAnnouncement } from '@/lib/announcement-dismissal';
import { AnnouncementBanner } from './announcement-banner';
import { AnnouncementModal } from './announcement-modal';

export interface AnnouncementData {
  lang: Lang;
  banner: PublicAnnouncement | null;
  modal: PublicAnnouncement | null;
  /** the cinematic flag: the float bar (and so the glass banner over heroes) */
  cine: boolean;
}

const NO_BANNER = (p: string) => p.startsWith('/verify') || p === '/explore/galaxy' || p.startsWith('/referensi/galaxy');
const NO_MODAL = (p: string) => p.startsWith('/verify');
const SESSION_KEY = 'surflix_ann_modal_shown';
/** the first hero crossfade is done at 7 s + 1.2 s (HERO-CAROUSEL-DIRECTION): the landing waits that long */
const LANDING_WAIT_MS = 8200;
const SETTLE_MS = 1500;
const QUIET_SCROLL_MS = 600;

/** a resync after a client navigation or a return to the tab waits at least this long since the last one */
const RESYNC_MS = 15_000;
let lastFetch: { at: number; lang: Lang; p: Promise<PublicAnnouncement[] | null> } | null = null;

/** GET /api/announcements/active (dismissals applied by the server), shared by the banner slot and the modal host. */
function fetchActive(lang: Lang, force: boolean): Promise<PublicAnnouncement[] | null> {
  const now = Date.now();
  if (!force && lastFetch && lastFetch.lang === lang && now - lastFetch.at < RESYNC_MS) return lastFetch.p;
  const p = fetch(`/api/announcements/active?lang=${lang}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { items?: PublicAnnouncement[] } | null) => d?.items ?? null)
    .catch(() => null);
  lastFetch = { at: now, lang, p };
  return p;
}

/**
 * Follow the visitor's language, and stay in step with the server (Raka m5): the layout persists across client
 * navigation, so on a route change or a return to the tab (at most every 15 s) the active list is read again. An
 * unpublished or ended announcement disappears, an edited one shows its new text, a newly published one appears.
 * A server re-render (router.refresh) that hands in new data wins too.
 */
function useLocalised(data: AnnouncementData) {
  const { lang } = useLang();
  const pathname = usePathname();
  const [items, setItems] = useState({ lang: data.lang, banner: data.banner, modal: data.modal });
  const [tick, setTick] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    setItems({ lang: data.lang, banner: data.banner, modal: data.modal });
  }, [data.lang, data.banner?.key, data.modal?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && setTick((t) => t + 1);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    // the first render already has the server's answer for this page
    if (first.current) {
      first.current = false;
      if (lang === items.lang) return;
    }
    let live = true;
    fetchActive(lang, lang !== items.lang).then((list) => {
      if (!live || !list) return;
      const banner = list.find((i) => i.format === 'banner') ?? null;
      const modal = list.find((i) => i.format === 'modal') ?? null;
      setItems((s) => (s.lang === lang && s.banner?.key === banner?.key && s.modal?.key === modal?.key ? s : { lang, banner, modal }));
    });
    return () => {
      live = false;
    };
  }, [lang, pathname, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return items;
}

export function AnnouncementBannerSlot({ data, hero }: { data: AnnouncementData; hero?: boolean }) {
  const pathname = usePathname() ?? '/';
  const { lang, banner } = useLocalised(data);
  if (!banner || NO_BANNER(pathname)) return null;
  // a glass strip over art: the cinematic landing (hero=true from the shell) or a title page under the float bar
  const float = data.cine && (hero || pathname.startsWith('/title/'));
  return <AnnouncementBanner key={banner.key} item={banner} lang={lang} float={float} />;
}

function busy(): boolean {
  // another dialog, sheet, search panel or menu is open, or a field has focus (a form being filled)
  if (document.querySelector('dialog[open], [aria-modal="true"], .sb-bar [aria-expanded="true"]')) return true;
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}

export function AnnouncementModalHost({ data, hero }: { data: AnnouncementData; hero?: boolean }) {
  const pathname = usePathname() ?? '/';
  const { lang, modal } = useLocalised(data);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // a title page opened to play (?play): the visitor is on their way to the film, not here for news
    const playIntent = pathname.startsWith('/title/') && new URLSearchParams(window.location.search).has('play');
    if (!modal || done || open || NO_MODAL(pathname) || playIntent) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {}
    if (readDismissed().includes(modal.key)) return;

    let timer = 0;
    let lastScroll = 0;
    const onScroll = () => (lastScroll = performance.now());
    window.addEventListener('scroll', onScroll, { passive: true });
    const landing = hero && !!document.querySelector('[data-lp-hero]');
    // 1.5 s after `load` (and, on the landing, not before 8.2 s from the navigation start: performance.now() is 0 there)
    let loadedAt = document.readyState === 'complete' ? performance.now() : 0;
    const onLoad = () => (loadedAt = performance.now());
    if (!loadedAt) window.addEventListener('load', onLoad, { once: true });

    const tryOpen = () => {
      const now = performance.now();
      const ready =
        loadedAt > 0 &&
        now - loadedAt >= SETTLE_MS &&
        (!landing || now >= LANDING_WAIT_MS) &&
        document.visibilityState === 'visible' &&
        now - lastScroll >= QUIET_SCROLL_MS &&
        !busy();
      if (ready) {
        try {
          sessionStorage.setItem(SESSION_KEY, modal.key);
        } catch {}
        setOpen(true);
        return;
      }
      timer = window.setTimeout(tryOpen, 300);
    };
    timer = window.setTimeout(tryOpen, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('load', onLoad);
    };
  }, [modal, done, open, pathname, hero]);

  if (!modal || !open) return null;
  return (
    <AnnouncementModal
      item={modal}
      lang={lang}
      onClosed={() => {
        dismissAnnouncement(modal.key);
        setOpen(false);
        setDone(true);
      }}
    />
  );
}
