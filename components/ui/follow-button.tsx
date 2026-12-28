/**
 * FollowButton: "Notify me when it's ready" for a title someone else already requested
 * (POST / DELETE /api/follow, see .planning/api/API-CONTRACT.md).
 *
 *  - not following: secondary button; signed out it opens the sign-in dialog ('request' context)
 *  - following: "You'll be notified" + an Unfollow button
 *  - right after following, if this browser has no push subscription yet, a one-line offer to turn on
 *    browser notifications. Permission is only asked when that button is clicked.
 *
 * Used by the detail modal and the request form (`layout="block"`, full width) and the trending hero
 * (`layout="inline"`, one row next to Details).
 */
'use client';

import { useState } from 'react';
import { Icons } from './icons';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { getPushStatus, pushSupported, subscribePush } from '@/lib/push-client';

interface FollowButtonProps {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath?: string | null;
  following: boolean;
  onChange: (following: boolean) => void;
  /** the server says the title no longer has an open request (or is already on Surflix) */
  onGone?: () => void;
  layout?: 'block' | 'inline';
  /** id of a hint paragraph the caller renders under the button */
  describedBy?: string;
}

type Offer = 'none' | 'ask' | 'busy' | 'done' | 'denied';

async function currentGuestId(fromViewer: string | null): Promise<string | null> {
  if (fromViewer) return fromViewer;
  try {
    const saved = JSON.parse(localStorage.getItem('surflix_guest_info') || '{}');
    if (saved.guestId) return saved.guestId as string;
  } catch {}
  // following creates the account's guest row; read it back
  try {
    const d = await (await fetch('/api/viewer', { cache: 'no-store' })).json();
    return d?.guestId ?? null;
  } catch {
    return null;
  }
}

export function FollowButton({
  tmdbId,
  mediaType,
  title,
  posterPath,
  following,
  onChange,
  onGone,
  layout = 'block',
  describedBy,
}: FollowButtonProps) {
  const { t } = useLang();
  const viewer = useViewer();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [offer, setOffer] = useState<Offer>('none');
  const wide = layout === 'block' ? ' w-full' : '';

  async function follow() {
    setMessage(null);
    if (viewer.status !== 'in') {
      viewer.openLogin('request');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tmdbId, mediaType, title, posterPath: posterPath ?? null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        viewer.openLogin('request');
      } else if (res.ok) {
        onChange(true);
        if (pushSupported()) {
          const s = await getPushStatus();
          if (s === 'default' || s === 'granted-no-push') setOffer('ask');
        }
      } else if (res.status === 409 && (data.code === 'notOpen' || data.code === 'alreadyAvailable')) {
        setMessage(t('hub.follow.gone'));
        onGone?.();
      } else {
        setMessage(t('hub.follow.error'));
      }
    } catch {
      setMessage(t('hub.follow.error'));
    } finally {
      setBusy(false);
    }
  }

  async function unfollow() {
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/follow', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tmdbId, mediaType }),
      });
      if (res.status === 401) viewer.openLogin('request');
      else if (res.ok) {
        onChange(false);
        setOffer('none');
      } else setMessage(t('hub.follow.error'));
    } catch {
      setMessage(t('hub.follow.error'));
    } finally {
      setBusy(false);
    }
  }

  async function turnOnPush() {
    setOffer('busy');
    const gid = await currentGuestId(viewer.guestId);
    if (!gid) {
      setOffer('ask');
      setMessage(t('hub.follow.error'));
      return;
    }
    const s = await subscribePush(gid);
    setOffer(s === 'subscribed' ? 'done' : s === 'denied' ? 'denied' : s === 'default' ? 'ask' : 'none');
  }

  const actions = following ? (
    <div className={`flex gap-2${layout === 'block' ? '' : ' flex-wrap'}`}>
      <span className={`rq-btn rq-btn-secondary rq-follow-on${layout === 'block' ? ' flex-1' : ''}`} aria-describedby={describedBy}>
        <span className="inline-flex items-center justify-center gap-1.5">
          <Icons.BellRing className="h-4 w-4 text-rq-accent" aria-hidden="true" />
          {t('hub.follow.following')}
        </span>
      </span>
      <button type="button" onClick={unfollow} disabled={busy} aria-busy={busy || undefined} className="rq-btn rq-btn-secondary">
        {t('hub.follow.unfollow')}
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={follow}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      className={`rq-btn rq-btn-secondary${wide}`}
    >
      <span className="inline-flex items-center justify-center gap-1.5">
        {busy ? (
          <Icons.Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Icons.Bell className="h-4 w-4" aria-hidden="true" />
        )}
        {busy ? t('hub.follow.busy') : t('hub.follow.notify')}
      </span>
    </button>
  );

  return (
    <div className={layout === 'block' ? 'flex flex-col gap-2' : 'contents'}>
      {actions}
      {/* status line: errors and the push offer; polite so screen readers hear the outcome of a click */}
      <div role="status" className={layout === 'block' ? '' : 'basis-full'}>
        {message && <p className="rq-small text-white">{message}</p>}
        {following && offer === 'ask' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-rq bg-rq-raised px-3 py-1">
            <span className="rq-small text-white">{t('hub.follow.pushAsk')}</span>
            <button type="button" onClick={turnOnPush} className="rq-small inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 hover:no-underline">
              {t('hub.follow.pushOn')}
            </button>
          </div>
        )}
        {following && offer === 'busy' && (
          <p className="rq-small inline-flex items-center gap-1.5 text-rq-muted">
            <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t('hub.follow.busy')}
          </p>
        )}
        {following && offer === 'done' && <p className="rq-small text-rq-muted">{t('hub.follow.pushDone')}</p>}
        {following && offer === 'denied' && <p className="rq-small text-rq-muted">{t('hub.follow.pushDenied')}</p>}
      </div>
    </div>
  );
}
