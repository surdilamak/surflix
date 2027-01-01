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

import { useEffect, useState } from 'react';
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

/** Follow the visitor's language: the server picked one from the cookie / Accept-Language; a switch re-reads. */
function useLocalised(data: AnnouncementData) {
  const { lang } = useLang();
  const [items, setItems] = useState({ lang: data.lang, banner: data.banner, modal: data.modal });
  useEffect(() => {
    if (lang === items.lang) return;
    const ctrl = new AbortController();
    fetch(`/api/announcements/active?lang=${lang}&all=1`, { signal: ctrl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: PublicAnnouncement[] } | null) => {
        if (!d?.items) return;
        const pick = (cur: PublicAnnouncement | null) => (cur ? d.items!.find((i) => i.id === cur.id) ?? cur : null);
        setItems((s) => ({ lang, banner: pick(s.banner), modal: pick(s.modal) }));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [lang, items.lang]);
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
