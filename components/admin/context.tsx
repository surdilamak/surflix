/**
 * AdminProvider — toast, confirmation dialog, and badge counts (pending requests, review queue, live announcements)
 * for the whole admin. One place for feedback, so each page doesn't need to build its own toast and confirm().
 *
 * Toasts (ADMIN-DIRECTION §3.6): bottom centre; success fades after 4 s; an error stays until dismissed and carries
 * Retry when the action can be repeated. Confirm: the guest modal skin, 440 wide; focus starts on Cancel for a
 * destructive act and on the confirm button otherwise; Esc and the scrim cancel; Tab stays in the dialog.
 */
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/ui/icons';

/** Fired on window right before a 401 sends the admin to the login page. */
export const AUTH_LOST_EVENT = 'surflix-admin-auth-lost';

/** /admin/login?next=<this page>, so signing in again lands where the admin was. */
export function loginHref(): string {
  const here = window.location.pathname + window.location.search;
  return here.startsWith('/admin') && !here.startsWith('/admin/login') ? `/admin/login?next=${encodeURIComponent(here)}` : '/admin/login';
}

interface Counts {
  pendingRequests: number;
  reviewQueue: number;
  downloading: number;
  liveAnnouncements: number;
}

export interface ConfirmOpts {
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ToastOpts {
  /** a Retry button (errors only) */
  retry?: () => void;
  /** a custom action ("Open", "Undo") */
  action?: { label: string; run: () => void };
}

interface Ctx {
  counts: Counts;
  refreshCounts: () => Promise<void>;
  toast: (message: string, tone?: 'success' | 'error', opts?: ToastOpts) => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  /** fetch JSON with 401 handling (back to login). A network failure resolves with status 0, it never throws. */
  api: (path: string, init?: RequestInit) => Promise<{ res: Response; data: any }>;
}

const AdminCtx = createContext<Ctx | null>(null);

export function useAdmin(): Ctx {
  const v = useContext(AdminCtx);
  if (!v) throw new Error('useAdmin must be used inside <AdminProvider>');
  return v;
}

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [counts, setCounts] = useState<Counts>({ pendingRequests: 0, reviewQueue: 0, downloading: 0, liveAnnouncements: 0 });
  const [toastState, setToastState] = useState<({ message: string; tone: 'success' | 'error' } & ToastOpts) | null>(null);
  const [dialog, setDialog] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      let res: Response;
      try {
        res = await fetch(path, init);
      } catch {
        // offline or no answer: the pages show their error state (status 0), not a spinner forever
        return { res: { ok: false, status: 0, headers: new Headers() } as unknown as Response, data: { network: true } };
      }
      if (res.status === 401) {
        // let an open form keep its work (the announcement editor listens), then come back here after signing in
        window.dispatchEvent(new Event(AUTH_LOST_EVENT));
        router.push(loginHref());
      }
      const data = await res.json().catch(() => ({}));
      return { res, data };
    },
    [router]
  );

  const refreshCounts = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/counts', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        setCounts({ pendingRequests: 0, reviewQueue: 0, downloading: 0, liveAnnouncements: 0, ...d });
      }
    } catch {}
  }, []);

  useEffect(() => {
    refreshCounts();
    const id = setInterval(refreshCounts, 30000);
    const onVisible = () => document.visibilityState === 'visible' && refreshCounts();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshCounts]);

  const toast = useCallback((message: string, tone: 'success' | 'error' = 'success', opts: ToastOpts = {}) => {
    setToastState({ message, tone, ...opts });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    // an error stays until it is dismissed; success fades after 4 s (6 s when it carries an action)
    if (tone === 'success') toastTimer.current = setTimeout(() => setToastState(null), opts.action ? 6000 : 4000);
  }, []);

  const confirm = useCallback((o: ConfirmOpts) => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    return new Promise<boolean>((resolve) => setDialog({ ...o, resolve }));
  }, []);
  const close = useCallback(
    (v: boolean) => {
      dialog?.resolve(v);
      setDialog(null);
      returnFocus.current?.focus?.();
    },
    [dialog]
  );

  useEffect(() => {
    if (!dialog) return;
    const card = dialogRef.current;
    card?.querySelector<HTMLElement>(dialog.danger ? '[data-cancel]' : '[data-confirm]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close(false);
      if (e.key !== 'Tab' || !card) return;
      const f = [...card.querySelectorAll<HTMLElement>('button')];
      if (f.length === 0) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0].focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialog, close]);

  const value = useMemo(() => ({ counts, refreshCounts, toast, confirm, api }), [counts, refreshCounts, toast, confirm, api]);

  return (
    <AdminCtx.Provider value={value}>
      {children}

      <div className="ad-toast-wrap" role="status" aria-live="polite">
        {toastState && (
          <div className="ad-toast" data-tone={toastState.tone}>
            {toastState.tone === 'success' ? <Icons.CheckCircle2 aria-hidden="true" /> : <Icons.XCircle aria-hidden="true" />}
            <span>{toastState.message}</span>
            {toastState.action && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  toastState.action!.run();
                  setToastState(null);
                }}
              >
                {toastState.action.label}
              </button>
            )}
            {toastState.retry && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  const r = toastState.retry!;
                  setToastState(null);
                  r();
                }}
              >
                Retry
              </button>
            )}
            {toastState.tone === 'error' && (
              <button type="button" className="btn btn--icon btn--sm" style={{ background: 'transparent' }} aria-label="Dismiss" onClick={() => setToastState(null)}>
                <Icons.X aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {dialog && (
        <div className="ad-modal" onClick={() => close(false)}>
          <div
            ref={dialogRef}
            className="ad-modal-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ad-dlg-t"
            aria-describedby={dialog.body ? 'ad-dlg-b' : undefined}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="ad-dlg-t" className="ad-h2">{dialog.title}</h2>
            {dialog.body && <div id="ad-dlg-b" className="ad-text ad-muted" style={{ marginTop: 8 }}>{dialog.body}</div>}
            <div className="ad-modal-actions">
              <button type="button" data-cancel className="btn btn--quiet ad-tool" onClick={() => close(false)}>
                {dialog.cancelLabel ?? 'Cancel'}
              </button>
              <button type="button" data-confirm className={`btn ${dialog.danger ? 'btn--danger' : 'btn--primary'}`} onClick={() => close(true)}>
                {dialog.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminCtx.Provider>
  );
}
