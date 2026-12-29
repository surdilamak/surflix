/**
 * NotifyBell: the notification bell in the shared PortalBar (landing, Request Hub, Reference).
 * Rendered only for a signed-in viewer; visible on phones too, next to the hamburger.
 *
 *  - Badge with the unread count (capped at "9+"), from GET /api/notifications.
 *  - Panel: native <dialog> (showModal: focus trap, Escape, inert page). A popover under the bell on
 *    desktop, a bottom sheet on phones (portal-bar.css .pb-inbox). Items with poster, text in the UI
 *    language (lib/notify-text.ts), relative time and unread styling; Mark all as read; load more by
 *    cursor; loading / empty / error states. Clicking an item marks it read and follows its url on the
 *    Request Hub host (lib/portal-urls.ts).
 *  - While the tab is open: polls every 60 s while visible and on focus / visibilitychange. New unread
 *    items show a toast (role="status") with Open, plus a soft Web Audio chime unless muted in the
 *    panel. Sound only plays after the visitor has interacted with the page.
 *  - Mute and the seen marker are parent-domain cookies (lib/notif-pref.ts), shared by all Surflix
 *    subdomains. Each new item is announced by one tab only (claim cookie, see claimFresh).
 *  - Service worker (public/sw.js): when a push arrives while a Surflix tab is focused, the worker asks
 *    the page first; the page polls, shows the toast and answers `handled`, so no duplicate OS notification.
 *
 * API: .planning/api/API-CONTRACT.md (GET /api/notifications, POST /api/notifications/read).
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { usePortal } from '@/lib/hooks/use-portal';
import { useOneDomain } from '@/components/one-domain-context';
import { armChime, playChime } from '@/lib/chime';
import { NOTIF_CLAIM, NOTIF_MUTE, NOTIF_SEEN, readNotifPref, writeNotifPref } from '@/lib/notif-pref';
import { inboxText, relativeTime, type InboxItem } from '@/lib/notify-text';
import { tmdbImage } from '@/lib/utils';

const POLL_MS = 60_000;
const PAGE = 20;
const CLAIM_WAIT_MS = 250;

const unreadAfter = (items: InboxItem[], at: number) => items.filter((i) => !i.readAt && Date.parse(i.createdAt) > at);

/**
 * Decide which polled items are new to this browser and move the seen marker past them. The marker
 * is a parent-domain cookie (lib/notif-pref.ts), so it is shared by every Surflix tab on every subdomain.
 * Several tabs can poll the same new item at once (Web Locks and BroadcastChannel are same-origin only,
 * and the tabs may sit on different subdomains), so each writes a random token to a short-lived claim
 * cookie, waits a moment, and only the tab whose token is still there (the last writer) announces it.
 */
async function claimFresh(items: InboxItem[], serverDate: string | null): Promise<InboxItem[]> {
  const seen = readNotifPref(NOTIF_SEEN);
  const seenAt = seen ? Date.parse(seen) : NaN;
  const newest = items[0]?.createdAt;
  if (Number.isNaN(seenAt)) {
    // first visit in this browser: the backlog is in the bell, no toast for old news. With an empty
    // inbox store "now" (server clock when available), so the very first item still counts as new.
    const server = serverDate ? Date.parse(serverDate) : NaN;
    writeNotifPref(NOTIF_SEEN, newest ?? new Date(Number.isNaN(server) ? Date.now() : server).toISOString());
    return [];
  }
  if (!newest) return [];
  if (unreadAfter(items, seenAt).length === 0) {
    if (Date.parse(newest) > seenAt) writeNotifPref(NOTIF_SEEN, newest);
    return [];
  }
  const token = Math.random().toString(36).slice(2);
  writeNotifPref(NOTIF_CLAIM, token, 30);
  await new Promise((r) => setTimeout(r, CLAIM_WAIT_MS));
  if (readNotifPref(NOTIF_CLAIM) !== token) return []; // another tab announces it
  // a tab that won an earlier claim may have moved the marker meanwhile
  const now = readNotifPref(NOTIF_SEEN);
  const at = Math.max(seenAt, now ? Date.parse(now) || 0 : 0);
  const fresh = unreadAfter(items, at);
  if (Date.parse(newest) > at) writeNotifPref(NOTIF_SEEN, newest);
  return fresh;
}

export function NotifyBell() {
  const viewer = useViewerOptional();
  if (!viewer || viewer.status !== 'in') return null;
  // a different account starts from a clean slate
  return <Bell key={viewer.name ?? ''} />;
}

interface Toast {
  item: InboxItem;
  more: number;
}

function Bell() {
  const { t, lang } = useLang();
  const { hubHref } = usePortal();
  const one = useOneDomain(); // IA v3: a Notification settings link at the foot of the panel (F11)
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const lastPoll = useRef(0);
  const stopped = useRef(false);

  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadingMore, setLoadingMore] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    armChime();
    setMuted(readNotifPref(NOTIF_MUTE) === '1');
  }, []);

  /** Poll the newest items; announce the unread ones newer than the seen marker. Resolves true if it announced any. */
  const poll = useCallback(async (): Promise<boolean> => {
    if (stopped.current) return false;
    lastPoll.current = Date.now();
    try {
      const res = await fetch(`/api/notifications?limit=10`, { cache: 'no-store' });
      if (res.status === 401) {
        stopped.current = true; // session ended; the bar re-renders signed out on the next viewer refresh
        return false;
      }
      if (!res.ok) return false;
      const data: { items: InboxItem[]; unread: number } = await res.json();
      setUnread(data.unread);
      const fresh = await claimFresh(data.items, res.headers.get('date'));
      if (fresh.length === 0) return false;
      // keep an open list in step
      setItems((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        return [...fresh.filter((f) => !ids.has(f.id)), ...prev];
      });
      setToast({ item: fresh[0], more: fresh.length - 1 });
      // read live: the visitor may have muted in another tab or on another Surflix site
      if (readNotifPref(NOTIF_MUTE) !== '1') playChime();
      return true;
    } catch {
      return false;
    }
  }, []);

  // polling: every 60 s while the tab is visible, and right away on focus / becoming visible
  useEffect(() => {
    poll();
    const maybe = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastPoll.current > 5_000) poll();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') poll();
    }, POLL_MS);
    document.addEventListener('visibilitychange', maybe);
    window.addEventListener('focus', maybe);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', maybe);
      window.removeEventListener('focus', maybe);
    };
  }, [poll]);

  // the service worker asks a focused tab before showing an OS notification (public/sw.js)
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'surflix:push') return;
      const port = e.ports?.[0];
      poll().then((shown) => port?.postMessage({ handled: shown && document.visibilityState === 'visible' }));
    };
    sw.addEventListener('message', onMessage);
    sw.startMessages?.();
    return () => sw.removeEventListener('message', onMessage);
  }, [poll]);

  // toast auto-hides
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 8_000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadFirst = useCallback(async () => {
    setListState('loading');
    try {
      const res = await fetch(`/api/notifications?limit=${PAGE}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data: { items: InboxItem[]; unread: number; nextCursor: string | null } = await res.json();
      setItems(data.items);
      setUnread(data.unread);
      setNextCursor(data.nextCursor);
      setListState('ready');
    } catch {
      setListState('error');
    }
  }, []);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/notifications?limit=${PAGE}&cursor=${encodeURIComponent(nextCursor)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data: { items: InboxItem[]; nextCursor: string | null } = await res.json();
      setItems((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        return [...prev, ...data.items.filter((i) => !ids.has(i.id))];
      });
      setNextCursor(data.nextCursor);
    } catch {
      // keep what is shown; the button stays so the visitor can try again
    } finally {
      setLoadingMore(false);
    }
  }

  // open / close the native dialog from state
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function openPanel() {
    const r = bellRef.current?.getBoundingClientRect();
    if (r) setPos({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - r.right)) });
    setToast(null); // the panel shows the same news
    setMuted(readNotifPref(NOTIF_MUTE) === '1');
    setOpen(true);
    loadFirst();
  }

  function closePanel() {
    setOpen(false);
  }

  async function markRead(body: { all: true } | { ids: string[] }) {
    try {
      const res = await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.unread === 'number') setUnread(d.unread);
      }
    } catch {}
  }

  function markAll() {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((i) => (i.readAt ? i : { ...i, readAt: now })));
    setUnread(0);
    markRead({ all: true });
  }

  function hrefOf(item: InboxItem) {
    return hubHref(item.url || '/requests');
  }

  function follow(item: InboxItem, e?: React.MouseEvent) {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) {
      // new tab: still mark it read, let the browser open the link
      if (!item.readAt) markRead({ ids: [item.id] });
      return;
    }
    e?.preventDefault();
    if (!item.readAt) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, readAt: new Date().toISOString() } : i)));
      setUnread((n) => Math.max(0, n - 1));
      markRead({ ids: [item.id] });
    }
    setOpen(false);
    setToast(null);
    const href = hrefOf(item);
    let target: URL | null = null;
    try {
      target = new URL(href, window.location.href);
    } catch {}
    // hubHref() is absolute in production; on the Hub itself stay client-side
    if (target && target.host === window.location.host) router.push(target.pathname + target.search + target.hash);
    else window.location.assign(href);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    writeNotifPref(NOTIF_MUTE, next ? '1' : '0');
  }

  const badge = unread > 9 ? '9+' : String(unread);
  const label = unread > 0 ? t('pb.notif.labelUnread', { n: unread }) : t('pb.notif.label');
  const hasUnread = items.some((i) => !i.readAt) || unread > 0;

  return (
    <>
      <button
        ref={bellRef}
        type="button"
        className="pb-bell"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? closePanel() : openPanel())}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {unread > 0 && (
          <span className="pb-bell-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </button>

      <dialog
        ref={dialogRef}
        className="pb-inbox"
        aria-labelledby="pb-inbox-title"
        style={pos ? ({ '--pb-inbox-top': `${pos.top}px`, '--pb-inbox-right': `${pos.right}px` } as React.CSSProperties) : undefined}
        onCancel={(e) => {
          e.preventDefault();
          closePanel();
        }}
        onClose={() => {
          setOpen(false);
          bellRef.current?.focus();
        }}
        onClick={(e) => {
          // a click on the ::backdrop lands on the <dialog> itself
          if (e.target === e.currentTarget) closePanel();
        }}
      >
        <div className="pb-inbox-in">
          <div className="pb-inbox-head">
            <h2 id="pb-inbox-title">{t('pb.notif.title')}</h2>
            <button type="button" className="pb-inbox-x" onClick={closePanel} aria-label={t('pb.notif.close')}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="pb-inbox-tools">
            <button type="button" role="switch" aria-checked={!muted} className="pb-inbox-sound" onClick={toggleMute}>
              <span className="pb-switch-track" aria-hidden="true">
                <span className="pb-switch-dot" />
              </span>
              {t('pb.notif.sound')}
            </button>
            <button type="button" className="pb-inbox-link" onClick={markAll} disabled={!hasUnread}>
              {t('pb.notif.markAll')}
            </button>
          </div>

          <div className="pb-inbox-body">
            {listState === 'loading' && (
              <ul className="pb-inbox-list" aria-busy="true" aria-label={t('pb.notif.loading')}>
                {[0, 1, 2].map((i) => (
                  <li key={i} className="pb-inbox-skel" aria-hidden="true">
                    <span />
                    <span />
                  </li>
                ))}
              </ul>
            )}
            {listState === 'error' && (
              <div className="pb-inbox-state" role="alert">
                <p>{t('pb.notif.error')}</p>
                <button type="button" className="pb-inbox-btn" onClick={loadFirst}>
                  {t('pb.notif.retry')}
                </button>
              </div>
            )}
            {listState === 'ready' && items.length === 0 && (
              <div className="pb-inbox-state">
                <p className="pb-inbox-state-h">{t('pb.notif.empty')}</p>
                <p>{t('pb.notif.emptySub')}</p>
              </div>
            )}
            {listState === 'ready' && items.length > 0 && (
              <ul className="pb-inbox-list">
                {items.map((item) => {
                  const text = inboxText(item, t);
                  const poster = tmdbImage(item.posterPath, 'w185');
                  return (
                    <li key={item.id}>
                      <a
                        href={hrefOf(item)}
                        className="pb-inbox-item"
                        data-unread={item.readAt ? undefined : ''}
                        onClick={(e) => follow(item, e)}
                        onAuxClick={(e) => follow(item, e)}
                      >
                        <span className="pb-inbox-poster">
                          {poster && <Image src={poster} alt="" width={40} height={60} sizes="40px" />}
                        </span>
                        <span className="pb-inbox-text">
                          <span className="pb-inbox-h">{text.heading}</span>
                          <span className="pb-inbox-b">{text.body}</span>
                          <time className="pb-inbox-time" dateTime={item.createdAt}>
                            {relativeTime(item.createdAt, lang)}
                          </time>
                        </span>
                        {!item.readAt && (
                          <span className="pb-inbox-dot">
                            <span className="sr-only">{t('pb.notif.unread')}</span>
                          </span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
            {listState === 'ready' && nextCursor && (
              <div className="pb-inbox-foot">
                <button type="button" className="pb-inbox-btn" onClick={loadMore} disabled={loadingMore} aria-busy={loadingMore || undefined}>
                  {loadingMore ? t('pb.notif.loading') : t('pb.notif.more')}
                </button>
              </div>
            )}
          </div>
          {one && (
            <div className="pb-inbox-settings">
              <a href="/me/settings" className="pb-inbox-link" onClick={(e) => { e.preventDefault(); closePanel(); router.push('/me/settings'); }}>
                {t('pb.notif.settings')}
              </a>
            </div>
          )}
        </div>
      </dialog>

      {/* in-tab toast for new items; always in the DOM so the live region is registered before it speaks */}
      <div className="pb-toast-wrap" role="status" aria-live="polite">
        {toast && (
          <div className="pb-toast">
            <span className="pb-toast-text">
              {inboxText(toast.item, t).heading}
              {toast.more > 0 && <span className="pb-toast-more"> {t('pb.notif.moreNew', { n: toast.more })}</span>}
            </span>
            <a href={hrefOf(toast.item)} className="pb-toast-open" onClick={(e) => follow(toast.item, e)}>
              {t('pb.notif.open')}
            </a>
            <button type="button" className="pb-toast-x" onClick={() => setToast(null)} aria-label={t('pb.notif.dismiss')}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </>
  );
}
