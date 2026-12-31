/**
 * Title page status block, signed in (copy §16.1 "Signed in", TITLE-PAGE.md "Action stack"; frames 152-5132,
 * 152-5664, 152-5946, 152-6145, 153-5701, 153-5908, 162-6212, 162-6680, 162-6948, 162-7402, 163-7062).
 * One tile per state: chip, one line, the actions. One Primary at most.
 *
 *  - available / partly   Play ↗ (Primary, deep link, new tab; with the Play handoff on: /api/watch, same tab, no ↗) · Watch later (Secondary toggle, aria-pressed;
 *                         when saved also "Remove from Watch later" as Text) · Suggest an improvement (Text →
 *                         RemarkFormModal). After a sign-in from this page Play gets focus and the status line
 *                         (role="status") reads "Signed in. Press Play to watch." (use-signin-return).
 *  - none / soon          Request this movie / series (Primary → RequestFormModal) + hub.detail.review.v3.
 *                         Once sent, the hook turns to 'mine' (markRequested) and the block becomes the track
 *                         at step 1, with the "Get a ping" card under it. `?request=1` (or the armed sign-in
 *                         return) opens the form once, then the param is removed.
 *  - mine                 the request's chip and hint, the StatusTrack, See your requests (Secondary).
 *  - follow / processing / requested (D2: Notify me works when busy in Jellyseerr only too)
 *                         off: Notify me when it's ready (Primary). on: Notified about chip, We'll notify you
 *                         (Secondary, aria-pressed=true; a click turns it off) + Stop notifying me (Text).
 *  - declined             the note under "Note from the admin" (or the no-note line), the "what now" line (S6).
 *  - delayed              hub.status.FAILED.hint + hub.title.failed.next.
 *  - house rule           as signed out, without the help link.
 * Errors stay inline in a polite region; when the browser is offline they say so (hub.title.offline).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bell, Bookmark, Plus } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { RequestFormModal } from '@/components/ui/request-form-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { StatusTrack } from '@/components/ui/status-track';
import type { GuestStatus } from '@/components/ui/status-chip';
import { iosWithoutInstall, usePushStatus } from '@/lib/hooks/use-push-status';
import type { TitleStateResult } from '@/lib/hooks/use-title-state';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { ActionRow, chipForRequestStatus, StatusChip, StatusLine, StatusTile, tpBtn } from './status-tile';
import {
  busyChip,
  houseRuleApplies,
  StatusChecking,
  StatusHouseRule,
  useSoonLine,
  type TitleStatusInput,
} from './status-signed-out';
import { useRequestReturn, useWatchReturn } from './use-signin-return';
import './status-blocks.css';

const ME_REQUESTS = '/me/requests';

/** the shape useTitleState and the request and remark dialogs take */
export function itemOf(d: TitleStatusInput): JellyseerrMediaItem {
  return {
    id: d.tmdbId,
    mediaType: d.type,
    ...(d.jsStatus ? { mediaInfo: { id: d.tmdbId, tmdbId: d.tmdbId, status: d.jsStatus } } : {}),
    ...(d.type === 'movie' ? { title: d.title, releaseDate: d.releaseDate ?? undefined } : { name: d.title, firstAirDate: d.releaseDate ?? undefined }),
    posterPath: d.posterPath ?? undefined,
  };
}

/** the inline error for a failed click: offline says so, anything else uses the caller's key */
function useFailText() {
  const { t } = useLang();
  return useCallback((key: string) => t(typeof navigator !== 'undefined' && navigator.onLine === false ? 'hub.title.offline' : key), [t]);
}

export function StatusSignedIn({ details, ts }: { details: TitleStatusInput; ts: TitleStateResult }) {
  const { page } = ts;
  const [requestOpen, setRequestOpen] = useState(false);
  // set when the request form succeeds here: the block shows the track and the ping card under it
  const [justSent, setJustSent] = useState(false);
  const item = itemOf(details);
  const blocked = houseRuleApplies(details, page);
  const requestable = (page === 'none' || page === 'soon') && !blocked;
  const openForm = useCallback(() => setRequestOpen(true), []);
  useRequestReturn(details.type, details.tmdbId, requestable, openForm);

  // ?request=1 on a title that can no longer be requested: drop it quietly
  useEffect(() => {
    if (page === 'checking' || requestable) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('request') !== '1') return;
    url.searchParams.delete('request');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [page, requestable]);

  let block: React.ReactNode;
  if (page === 'checking') block = <StatusChecking />;
  else if (blocked) block = <StatusHouseRule />;
  else if (page === 'available' || page === 'partly') block = <ReadyBlock details={details} ts={ts} item={item} />;
  else if (page === 'mine') block = <MineBlock status={ts.openStatus} />;
  else if (page === 'follow' || page === 'processing' || page === 'requested') block = <FollowBlock details={details} ts={ts} />;
  else if (page === 'declined') block = <ClosedBlock kind="declined" note={ts.closed?.adminNote ?? null} />;
  else if (page === 'delayed') block = <ClosedBlock kind="delayed" note={null} />;
  else block = <RequestBlock details={details} soon={page === 'soon'} onRequest={openForm} />;

  return (
    <>
      {block}
      {justSent && page === 'mine' && <PingCard />}
      <RequestFormModal
        item={requestOpen ? item : null}
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        onSuccess={() => {
          setRequestOpen(false);
          setJustSent(true);
        }}
      />
    </>
  );
}

function ReadyBlock({ details, ts, item }: { details: TitleStatusInput; ts: TitleStateResult; item: JellyseerrMediaItem }) {
  const { t } = useLang();
  const viewer = useViewer();
  const failText = useFailText();
  const { playRef, liveKey } = useWatchReturn(details.type, details.tmdbId, true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const saved = viewer.isSaved(details.type, details.tmdbId);
  const partly = ts.page === 'partly';

  async function toggleLater() {
    setBusy(true);
    setMsg(null);
    const ok = await viewer.toggleLater(details.type, details.tmdbId);
    if (!ok) setMsg(failText('later.err'));
    setBusy(false);
  }

  return (
    <StatusTile>
      <StatusChip state={partly ? 'partly' : 'ready'} />
      <StatusLine>
        <span role="status">{liveKey ? t(liveKey) : t(partly ? 'hub.status.PARTIALLY_AVAILABLE.hint' : 'hub.status.AVAILABLE.hint')}</span>
      </StatusLine>
      <ActionRow>
        {ts.handoff ? (
          // handoff on (PLAN sso-direct-play M1): same tab, so closing the player comes back to this page
          <a
            ref={playRef}
            href={ts.playHref}
            className={tpBtn('primary')}
            aria-label={t('hub.title.play.aria', { title: details.title })}
            data-returned={liveKey ? '' : undefined}
          >
            {t('hub.home3.play')}
          </a>
        ) : (
          <a
            ref={playRef}
            href={ts.watchHref}
            target="_blank"
            rel="noopener"
            className={tpBtn('primary')}
            aria-label={t('hub.home3.play.aria', { title: details.title })}
            data-returned={liveKey ? '' : undefined}
          >
            {t('hub.home3.play')}
            <ArrowUpRight aria-hidden="true" />
          </a>
        )}
        <button type="button" className={tpBtn('secondary')} aria-pressed={saved} disabled={busy} onClick={toggleLater}>
          <Bookmark aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
          {t(saved ? 'hub.title.later.saved' : 'later.add')}
        </button>
        {saved && (
          <button type="button" className={tpBtn('text')} disabled={busy} onClick={toggleLater}>
            {t('hub.title.later.remove')}
          </button>
        )}
        <button type="button" className={tpBtn('text')} onClick={() => setRemarkOpen(true)}>
          {t('hub.detail.improve')}
        </button>
      </ActionRow>
      <p className="tp-msg" role="status">
        {msg}
      </p>
      <RemarkFormModal
        item={remarkOpen ? item : null}
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        onSuccess={() => {
          setRemarkOpen(false);
          setMsg(t('hub.toast.noteSent'));
        }}
      />
    </StatusTile>
  );
}

function RequestBlock({ details, soon, onRequest }: { details: TitleStatusInput; soon: boolean; onRequest: () => void }) {
  const { t } = useLang();
  const soonLine = useSoonLine(details.releaseDate);
  return (
    <StatusTile>
      <StatusChip state={soon ? 'soon' : 'none'} />
      <StatusLine>{soon ? soonLine : t('hub.title.in.missing.line')}</StatusLine>
      <ActionRow>
        <button type="button" className={tpBtn('primary')} onClick={onRequest} aria-describedby="tp-review-note">
          <Plus aria-hidden="true" />
          {t(details.type === 'movie' ? 'hub.detail.requestMovie' : 'hub.detail.requestSeries')}
        </button>
      </ActionRow>
      <p id="tp-review-note" className="tp-small">
        {t('hub.detail.review.v3')}
      </p>
    </StatusTile>
  );
}

const TRACKED = new Set(['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING']);
/** step number of a tracked status on the four-step track */
const STEP_OF: Record<string, number> = { PENDING_ADMIN: 1, APPROVED: 2, ON_SCHEDULE: 2, PROCESSING: 3 };

function MineBlock({ status }: { status: string | null }) {
  const { t } = useLang();
  const s = (status && TRACKED.has(status) ? status : 'PENDING_ADMIN') as GuestStatus;
  return (
    <StatusTile>
      <StatusChip state={chipForRequestStatus(s)} />
      <StatusLine>{t(`hub.status.${s}.hint`)}</StatusLine>
      {/* text alternative for the track (Uli m5): "Step 3 of 4: Downloading" */}
      <p className="sr-only">{t('hub.title.track.step', { n: STEP_OF[s] ?? 1, total: 4, status: t(`hub.status.${s}`) })}</p>
      <StatusTrack status={s} className="tp-track" />
      <ActionRow>
        <Link href={ME_REQUESTS} className={tpBtn('secondary')}>
          {t('hub.title.seeRequests')}
        </Link>
      </ActionRow>
    </StatusTile>
  );
}

function FollowBlock({ details, ts }: { details: TitleStatusInput; ts: TitleStateResult }) {
  const { t } = useLang();
  const viewer = useViewer();
  const failText = useFailText();
  const [busy, setBusy] = useState(false);
  // ok = the outcome for screen readers only (the visible line already changed); err = shown
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const on = ts.following;

  async function send(method: 'POST' | 'DELETE') {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/follow', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          method === 'POST'
            ? { tmdbId: details.tmdbId, mediaType: details.type, title: details.title, posterPath: details.posterPath ?? null }
            : { tmdbId: details.tmdbId, mediaType: details.type },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) viewer.openLogin('request');
      else if (res.ok) {
        ts.setFollowing(method === 'POST');
        setMsg({ text: t(method === 'POST' ? 'hub.follow.followingHint' : 'hub.title.in.follow.line'), err: false });
      } else if (res.status === 409 && (data.code === 'notOpen' || data.code === 'alreadyAvailable')) {
        setMsg({ text: t('hub.follow.gone'), err: true });
        ts.recheck();
      } else setMsg({ text: failText('hub.follow.error'), err: true });
    } catch {
      setMsg({ text: failText('hub.follow.error'), err: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <StatusTile>
      <StatusChip state={on ? 'following' : busyChip(ts.page, ts.openStatus)} />
      <StatusLine>{t(on ? 'hub.follow.followingHint' : 'hub.title.in.follow.line')}</StatusLine>
      <ActionRow>
        {on ? (
          <>
            <button type="button" className={tpBtn('secondary')} aria-pressed="true" disabled={busy} onClick={() => send('DELETE')}>
              <Bell aria-hidden="true" />
              {t('hub.follow.following')}
            </button>
            <button type="button" className={tpBtn('text')} disabled={busy} onClick={() => send('DELETE')}>
              {t('hub.follow.unfollow')}
            </button>
          </>
        ) : (
          <button type="button" className={tpBtn('primary')} disabled={busy} aria-busy={busy || undefined} onClick={() => send('POST')}>
            <Bell aria-hidden="true" />
            {t('hub.follow.notify')}
          </button>
        )}
      </ActionRow>
      {/* polite live region: the outcome of a click (errors shown, success for screen readers only) */}
      <p className={msg && !msg.err ? 'sr-only' : 'tp-msg'} role="status">
        {msg?.text}
      </p>
    </StatusTile>
  );
}

function ClosedBlock({ kind, note }: { kind: 'declined' | 'delayed'; note: string | null }) {
  const { t } = useLang();
  return (
    <StatusTile>
      <StatusChip state={kind} />
      {kind === 'declined' ? (
        <>
          <StatusLine>{t(note ? 'hub.status.REJECTED.hint' : 'hub.title.rejected.nonote')}</StatusLine>
          {note && (
            <div className="tp-note">
              <p className="tp-note-label">{t('hub.title.adminNote')}</p>
              <p className="tp-note-text">{note}</p>
            </div>
          )}
          <p className="tp-small">{t('hub.title.rejected.next')}</p>
        </>
      ) : (
        <StatusLine>
          {t('hub.status.FAILED.hint')} {t('hub.title.failed.next')}
        </StatusLine>
      )}
      <ActionRow>
        <Link href={ME_REQUESTS} className={tpBtn('secondary')}>
          {t('hub.title.seeRequests')}
        </Link>
      </ActionRow>
    </StatusTile>
  );
}

/** "Get a ping when it's ready?" under the track, right after a request from this page (162-6212) */
export function PingCard() {
  const { t } = useLang();
  const viewer = useViewer();
  const push = usePushStatus();
  const [ios, setIos] = useState(false);
  const [asked, setAsked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  // already subscribed when the card would first show: the request line covers it, no card
  const [initial, setInitial] = useState<string | null>(null);
  useEffect(() => setIos(iosWithoutInstall()), []);
  useEffect(() => {
    if (initial === null && push.status !== 'loading') setInitial(push.status);
  }, [initial, push.status]);

  if (dismissed || push.status === 'loading' || initial === null || initial === 'subscribed') return null;
  if (push.status === 'subscribed') {
    return asked ? (
      <p className="tp-ping tp-ping--done" role="status">
        {t('hub.prompt.done')}
      </p>
    ) : null;
  }
  const canAsk = push.status === 'default' || push.status === 'granted-no-push';
  if (!canAsk && !ios && push.status !== 'denied') return null;

  async function enable() {
    let gid = viewer.guestId;
    if (!gid) {
      try {
        gid = JSON.parse(localStorage.getItem('surflix_guest_info') || '{}').guestId ?? null;
      } catch {}
    }
    if (!gid) return;
    setBusy(true);
    setAsked(true);
    await push.enable(gid);
    setBusy(false);
  }

  return (
    <section className="tp-status tp-ping" aria-labelledby="tp-ping-h">
      <h2 id="tp-ping-h" className="tp-ping-h">
        {t('hub.title.ping.h')}
      </h2>
      <p className="tp-status-line">{t('hub.follow.followingHint')}</p>
      {ios && !canAsk && <p className="tp-status-line">{t('hub.title.ping.ios')}</p>}
      {push.status === 'denied' && (
        <p className="tp-status-line" role={asked ? 'alert' : undefined}>
          {t('hub.prompt.denied')}
        </p>
      )}
      <ActionRow>
        {canAsk && (
          <button type="button" className={tpBtn('primary')} disabled={busy} aria-busy={busy || undefined} onClick={enable}>
            <Bell aria-hidden="true" />
            {t('hub.prompt.yes')}
          </button>
        )}
        <button type="button" className={tpBtn('text')} onClick={() => setDismissed(true)}>
          {t('hub.title.ping.no')}
        </button>
      </ActionRow>
    </section>
  );
}
