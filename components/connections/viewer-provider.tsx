/**
 * ViewerProvider: who is looking at the portal (a Jellyfin account, optional) and which titles they
 * have already watched. Signed out, everything works exactly as before; signing in only adds marks.
 * The login dialog lives here so there is one instance for the whole portal.
 */
'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from './lang-provider';
import { GetAccess } from './get-access';
import { useOneDomain } from '@/components/one-domain-context';
import { GetAccessButton } from '@/components/get-access-dialog';
import { clearLocalGuestData, hadViewer, markViewerSeen } from '@/lib/guest-local';
import { loadAppConfig } from '@/lib/hooks/use-app-config';
import './viewer-dialog.css';

interface ViewerCtx {
  status: 'loading' | 'out' | 'in';
  name: string | null;
  /** how they signed in: 'form' = Surflix sign-in form, 'jellyfin' = the Jellyfin plugin cookie (ends only by signing out of Jellyfin) */
  via: 'form' | 'jellyfin' | null;
  /** Request Hub guest id linked to the signed-in account (null signed out or not linked yet) */
  guestId: string | null;
  /** true if the viewer is signed in AND has finished this title */
  isWatched: (mediaType: string | null | undefined, tmdbId: number | null | undefined) => boolean;
  /** true if the viewer is signed in AND saved this title to Watch later */
  isSaved: (mediaType: string | null | undefined, tmdbId: number | null | undefined) => boolean;
  /** Save or unsave. Signed out, this opens the sign-in dialog instead. Resolves false if the request failed. */
  toggleLater: (mediaType: string, tmdbId: number) => Promise<boolean>;
  /**
   * Open the sign-in dialog. The context picks the lead sentence so it fits why the visitor is asked:
   * 'request' (Request Hub form), 'watch' (a Watch button), 'track' (My requests). No context = the
   * default lead about watched marks on maps.
   */
  openLogin: (context?: LoginContext, opts?: LoginOptions) => void;
  logout: () => Promise<void>;
}

export type LoginContext = 'request' | 'watch' | 'track';

/**
 * IA v3 return path (F3): `onSuccess` runs once the sign-in worked (e.g. open the request form for the
 * title the person was looking at); `next` is the same-origin URL to come back to, sent to POST
 * /api/viewer (which only echoes a safe path). Sign-in is in-page, so the URL rarely changes; when the
 * page has to reload (the signed-out Home), the browser goes to `next`.
 */
export interface LoginOptions {
  next?: string;
  onSuccess?: () => void;
}

/** Contact for visitors who have no Surflix account yet (lives with the Get access disclosure). */
export { ADMIN_EMAIL } from './get-access';

const Ctx = createContext<ViewerCtx | null>(null);

export function ViewerProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [status, setStatus] = useState<ViewerCtx['status']>('loading');
  const [name, setName] = useState<string | null>(null);
  const [via, setVia] = useState<'form' | 'jellyfin' | null>(null);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [played, setPlayed] = useState<Set<string>>(new Set());
  const [later, setLater] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<LoginContext | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const after = useRef<LoginOptions | null>(null);
  const one = useOneDomain();

  const apply = useCallback((d: { loggedIn?: boolean; name?: string; via?: 'form' | 'jellyfin'; played?: string[]; later?: string[]; guestId?: string | null }) => {
    if (d.loggedIn) {
      // the account's requests are read by its own guestId (useMyRequests), never copied into this
      // browser's storage: a copy would outlive the session (QA M1). Only note that a session existed.
      markViewerSeen();
      setStatus('in');
      setName(d.name ?? null);
      setVia(d.via ?? 'form');
      setGuestId(d.guestId ?? null);
      setPlayed(new Set(d.played ?? []));
      setLater(new Set(d.later ?? []));
    } else {
      // a session that ended elsewhere (signed out in Watch, or expired): forget its local data too
      if (hadViewer()) clearLocalGuestData();
      setStatus('out');
      setName(null);
      setVia(null);
      setGuestId(null);
      setPlayed(new Set());
      setLater(new Set());
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/viewer', { cache: 'no-store' });
      apply(await res.json());
    } catch {
      setStatus('out');
    }
  }, [apply]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const logout = useCallback(async () => {
    clearLocalGuestData(); // before the network call, so a failed DELETE still leaves nothing behind
    await fetch('/api/viewer', { method: 'DELETE' }).catch(() => {});
    apply({ loggedIn: false });
    // Play handoff on (PLAN sso-direct-play M1, §12 Q2 = yes): also sign out Jellyfin web in this browser. The
    // plugin's SignOut page posts /Sessions/Logout with the stored token, clears it and comes back here
    // (returnTo is allow-listed there). Off: nothing more happens, exactly as before.
    const config = await loadAppConfig().catch(() => null);
    const jf = (config?.jellyfinUrl || '').replace(/\/+$/, '');
    if (config?.playHandoff && jf) {
      window.location.assign(`${jf}/SurflixSso/SignOut#r=${encodeURIComponent(window.location.href)}`);
    }
  }, [apply]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/viewer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.get('username'), password: form.get('password'), ...(after.current?.next ? { next: after.current.next } : {}) }),
      });
      if (res.ok) {
        await refresh();
        setOpen(false);
        const then = after.current;
        after.current = null;
        then?.onSuccess?.();
      } else {
        const code = res.status === 401 ? 'credentials' : res.status === 429 ? 'rate' : 'unavailable';
        setError(t(`viewer.err.${code}`));
      }
    } catch {
      setError(t('viewer.err.unavailable'));
    } finally {
      setBusy(false);
    }
  }

  const openLogin = useCallback((ctx?: LoginContext, opts?: LoginOptions) => {
    setError(null);
    after.current = opts && typeof opts === 'object' && !('nativeEvent' in opts) ? opts : null;
    // ignore non-string arguments so `onClick={viewer.openLogin}` (which passes the event) still works
    setContext(typeof ctx === 'string' ? ctx : null);
    setOpen(true);
  }, []);

  const toggleLater = useCallback(
    async (mediaType: string, tmdbId: number) => {
      if (status !== 'in') {
        openLogin();
        return true;
      }
      const key = `${mediaType}:${tmdbId}`;
      const save = !later.has(key);
      const flip = (on: boolean) =>
        setLater((prev) => {
          const next = new Set(prev);
          if (on) next.add(key);
          else next.delete(key);
          return next;
        });
      flip(save); // optimistic; rolled back below if the request fails
      try {
        const res = await fetch('/api/viewer/later', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mediaType, tmdbId, save }),
        });
        if (res.status === 401) {
          flip(!save);
          await refresh(); // session expired: the header now shows signed out
          openLogin();
          return true;
        }
        if (!res.ok) throw new Error(String(res.status));
        return true;
      } catch {
        flip(!save);
        return false;
      }
    },
    [status, later, openLogin, refresh]
  );

  const value = useMemo<ViewerCtx>(
    () => ({
      status,
      name,
      via,
      guestId,
      isWatched: (mt, id) => status === 'in' && !!mt && !!id && played.has(`${mt}:${id}`),
      isSaved: (mt, id) => status === 'in' && !!mt && !!id && later.has(`${mt}:${id}`),
      toggleLater,
      openLogin,
      logout,
    }),
    [status, name, via, guestId, played, later, toggleLater, openLogin, logout]
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <dialog
        ref={dialogRef}
        className="ref-viewer-dialog"
        onClose={(e) => {
          // React passes a nested dialog's close (Get access, stacked on top) up the tree: ignore it, so
          // one Esc closes only the top dialog and the typed sign-in form stays (QA m3)
          if (e.target !== e.currentTarget) return;
          setOpen(false);
          after.current = null;
        }}
        aria-labelledby="ref-viewer-title"
      >
        <form onSubmit={submit}>
          <h2 id="ref-viewer-title">{t('viewer.title')}</h2>
          {/* IA v3: from the bar or the Account sheet the lead is about the account, not about map marks */}
          <p>{t(context ? `viewer.lead.${context}` : one ? 'viewer.lead.generic' : 'viewer.lead')}</p>
          <label>
            {t('viewer.user')}
            <input name="username" autoComplete="username" required maxLength={100} />
          </label>
          <label>
            {t('viewer.pass')}
            <input name="password" type="password" autoComplete="current-password" maxLength={200} />
          </label>
          {error && <p role="alert" className="ref-viewer-error">{error}</p>}
          <small>{t('viewer.privacy')}</small>
          {one ? (
            <div className="ref-viewer-access">
              {t('hub.noAccount')}{' '}
              <GetAccessButton className="ref-viewer-access-btn" signIn={() => {}} />
            </div>
          ) : (
            <GetAccess />
          )}
          <div className="ref-viewer-actions">
            <button type="button" onClick={() => setOpen(false)}>{t('viewer.cancel')}</button>
            <button type="submit" disabled={busy}>{busy ? t('viewer.busy') : t('viewer.submit')}</button>
          </div>
        </form>
      </dialog>
    </Ctx.Provider>
  );
}

export function useViewer(): ViewerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useViewer must be used inside <ViewerProvider>');
  return v;
}

/** Same as useViewer, but null outside a ViewerProvider (for shared chrome such as the portal bar). */
export function useViewerOptional(): ViewerCtx | null {
  return useContext(Ctx);
}
