/**
 * Request Form Modal — account name (read only) + optional notes, in a native <dialog> (HubDialog).
 * API errors come back as codes and are translated here (`hub.err.<code>`); raw server text is never shown.
 *
 * Notes field examples:
 * - "Tolong sertakan subtitle Bahasa Indonesia"
 * - "File film yang ada sekarang jelek, mohon di-replace"
 * - "Episode terakhir hilang, request ulang"
 */
'use client';

import { useState, useEffect, useRef } from 'react';
import { Icons } from './icons';
import { HubDialog } from './hub-dialog';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { SignInGate, ViewerNameField } from './viewer-gate';
import { FollowButton } from './follow-button';
import { markRequested } from '@/lib/hooks/use-requested';
import { usePushStatus } from '@/lib/hooks/use-push-status';
import { StatusChip } from './status-chip';
import { NotifyPrompt } from './notify-prompt';

interface RequestFormModalProps {
  item: JellyseerrMediaItem | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /**
   * 'toast' (default, v1): the page closes the dialog and shows its toast in onSuccess.
   * 'inline' (IA stage 2): the dialog itself turns into the result, the Requested chip and one sentence,
   * with the notification prompt under it (S2-08). onSuccess still fires (for refreshes); no toast.
   */
  successMode?: 'toast' | 'inline';
}

const GUEST_INFO_KEY = 'surflix_guest_info';

/** Error codes POST /api/request can return; anything else falls back to hub.err.unknown */
const KNOWN_CODES = new Set(['alreadyAvailable', 'alreadyProcessing', 'alreadyRequested', 'needsLogin', 'invalid', 'rateLimited', 'houseRule']);

// Quick note suggestions (dictionary keys hub.form.s1..s4; note text follows the selected language)
const NOTE_KEYS = ['s1', 's2', 's3', 's4'] as const;

export function RequestFormModal({ item, open, onClose, onSuccess, successMode = 'toast' }: RequestFormModalProps) {
  const { t } = useLang();
  const one = useOneDomain();
  const viewer = useViewer();
  const [guestId, setGuestId] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showNoteField, setShowNoteField] = useState(false);
  // 409 alreadyRequested: 'follow' = someone else's open request (offer Notify me), 'mine' = the viewer's own
  const [duplicate, setDuplicate] = useState<null | 'follow' | 'mine'>(null);
  const [following, setFollowing] = useState(false);
  // inline success: the guest id the request was filed under (feeds the push prompt)
  const [sent, setSent] = useState<null | { guestId: string | null; pinged: boolean }>(null);
  const push = usePushStatus();
  const sentRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  useEffect(() => {
    if (open && typeof window !== 'undefined') {
      const saved = localStorage.getItem(GUEST_INFO_KEY);
      if (saved) {
        try {
          const { guestId: gid } = JSON.parse(saved);
          if (gid) setGuestId(gid);
        } catch {}
      }
      // Reset transient state when reopening — onSuccess never resets loading,
      // so without this the submit button stays stuck in loading on the next open.
      setNote('');
      setShowNoteField(false);
      setLoading(false);
      setError(null);
      setDuplicate(null);
      setFollowing(false);
      setSent(null);
    }
  }, [open]);

  async function handleSubmit() {
    setError(null);

    if (viewer.status !== 'in') {
      viewer.openLogin('request');
      return;
    }
    if (!item) return;

    setLoading(true);

    try {
      const res = await fetch('/api/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId,
          guestNote: note.trim() || undefined,
          tmdbId: item.id,
          mediaType: item.mediaType,
          title: item.title || item.name,
          posterPath: item.posterPath,
          backdropPath: item.backdropPath,
          overview: item.overview,
          releaseDate: item.releaseDate || item.firstAirDate,
          rating: item.voteAverage,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setLoading(false);
        viewer.openLogin('request');
        return;
      }

      if (res.status === 409 && data.code === 'alreadyRequested' && (data.canFollow || data.mine)) {
        setDuplicate(data.canFollow ? 'follow' : 'mine');
        setLoading(false);
        return;
      }

      if (!res.ok) {
        const code = typeof data.code === 'string' && KNOWN_CODES.has(data.code) ? data.code : 'unknown';
        setError(t(`hub.err.${code}`));
        setLoading(false);
        return;
      }

      localStorage.setItem(GUEST_INFO_KEY, JSON.stringify({
        name: viewer.name ?? '',
        guestId: data.guestId,
      }));

      // every surface showing this title switches to "You requested this" without a reload
      markRequested(item.mediaType, item.id);
      if (successMode === 'inline') {
        setSent({ guestId: typeof data.guestId === 'string' ? data.guestId : guestId ?? null, pinged: push.status === 'subscribed' });
        setLoading(false);
      }
      onSuccess();
    } catch (err) {
      setError(t('hub.remark.network'));
      setLoading(false);
    }
  }

  function applySuggestion(value: string) {
    setNote(value);
    setShowNoteField(true);
  }

  if (!item) return null;

  return (
    <HubDialog open={open} onClose={onClose} labelledBy="rq-request-title">
      <div className="p-5">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <p className="mb-1 text-xs font-medium text-rq-accent">
            {t(item.mediaType === 'movie' ? 'hub.form.requestMovie' : 'hub.form.requestSeries')}
          </p>
          <h2 id="rq-request-title" className="rq-h2">
            {item.title || item.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('hub.form.close')}
          className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center rounded-rq text-rq-muted hover:bg-rq-raised hover:text-white"
        >
          <Icons.X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {sent ? (
        // Request sent: the form turns into its result, in place (no toast, review M4/T6)
        <div className="space-y-4">
          <div role="status" className="space-y-3">
            <StatusChip status="PENDING_ADMIN" />
            {/* focus lands here: the submit button it replaces is gone */}
            <p ref={sentRef} tabIndex={-1} className="rq2-lead outline-none">{t(sent.pinged ? 'hub.sent.linePinged' : 'hub.sent.line')}</p>
          </div>
          {!sent.pinged && <NotifyPrompt guestId={sent.guestId} />}
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="rq-btn rq-btn-secondary">
              {t('hub.form.close')}
            </button>
          </div>
        </div>
      ) : viewer.status !== 'in' ? (
        <SignInGate />
      ) : (
      <div className="space-y-3">
        <ViewerNameField />

        {/* Notes section */}
        {!showNoteField ? (
          <div>
            <button
              type="button"
              onClick={() => setShowNoteField(true)}
              className="flex w-full items-center justify-between rounded-rq bg-rq-raised px-3 min-h-11 text-left rq-small text-rq-muted transition-colors hover:bg-[#2e2e33] hover:text-white"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icons.Plus className="h-3 w-3" />
                {t('hub.form.addNote')}
              </span>
              <Icons.ChevronRight className="h-3 w-3" />
            </button>

            {/* Quick suggestions */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {NOTE_KEYS.map((k) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => applySuggestion(t(`hub.form.${k}v`))}
                  className="rounded-rq bg-rq-raised px-3 min-h-10 pointer-coarse:min-h-11 inline-flex items-center text-xs text-rq-muted transition-colors hover:bg-[#2e2e33] hover:text-white"
                >
                  {t(`hub.form.${k}`)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="rq-request-note" className="rq-small text-rq-muted">{t('hub.form.note')}</label>
              <button
                type="button"
                onClick={() => { setShowNoteField(false); setNote(''); }}
                className="rq-small inline-flex min-h-11 items-center px-2 text-rq-muted hover:text-white"
              >
                {t('hub.form.remove')}
              </button>
            </div>
            <textarea
              id="rq-request-note"
              aria-describedby="rq-request-note-count"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('hub.form.notePh')}
              className="rq-input w-full resize-none"
              maxLength={200}
              rows={3}
              autoFocus
            />
            <p id="rq-request-note-count" className="mt-1 text-xs text-rq-muted text-right">
              <span aria-hidden="true">{note.length}/200</span>
              <span className="sr-only">{t('hub.form.noteCount', { n: note.length })}</span>
            </p>
          </div>
        )}

        {duplicate && (
          <div role="alert" className="flex items-start gap-2 rounded-rq bg-rq-raised p-3">
            <Icons.Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
            <p className="rq-small text-white">
              {duplicate === 'mine' ? (
                <>
                  {t(one ? 'hub.err.alreadyRequestedMine.v3' : 'hub.err.alreadyRequestedMine')}{' '}
                  <a href={one ? '/me/requests' : '/requests'} className="underline underline-offset-4">{t(one ? 'pb.acct.requests' : 'hub.nav.requests')}</a>
                </>
              ) : (
                t(following ? 'hub.follow.followingHint' : 'hub.err.alreadyRequestedFollow')
              )}
            </p>
          </div>
        )}

        {duplicate === 'follow' && (item.mediaType === 'movie' || item.mediaType === 'tv') && (
          <FollowButton
            tmdbId={item.id}
            mediaType={item.mediaType}
            title={item.title || item.name || ''}
            posterPath={item.posterPath}
            following={following}
            onChange={setFollowing}
          />
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-rq bg-rq-raised p-3">
            <Icons.AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rq-red" aria-hidden="true" />
            <p className="rq-small text-white">{error}</p>
          </div>
        )}

        {/* The house rule sits where the decision happens, before sending: text only, never a block */}
        {!duplicate && (
          <p className="rq-small text-rq-muted">{t('hub.form.houseRule')}</p>
        )}

        {!duplicate && (
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading}
          className="rq-btn rq-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('hub.form.submitting')}
            </span>
          ) : (
            t('hub.form.submit')
          )}
        </button>
        )}

        <p className="text-center text-xs text-rq-muted">
          {t('hub.form.cookie')}
        </p>
      </div>
      )}
      </div>
    </HubDialog>
  );
}
