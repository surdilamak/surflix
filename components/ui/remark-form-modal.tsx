/**
 * Remark Form Modal — "Request Improvement" for films that are already AVAILABLE/PROCESSING
 *
 * Differences from RequestFormModal:
 * - Note is REQUIRED
 * - Label & copy adapted to the improvement context, not a new request
 * - Suggestions focus on subtitles, replacement, missing episodes, dubbed audio
 * Native <dialog> via HubDialog; API errors arrive as codes and are translated (`hub.remark.err.<code>`).
 */
'use client';

import { useState, useEffect } from 'react';
import { Icons } from './icons';
import { HubDialog } from './hub-dialog';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { SignInGate, ViewerNameField } from './viewer-gate';

interface RemarkFormModalProps {
  item: JellyseerrMediaItem | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const GUEST_INFO_KEY = 'surflix_guest_info';

// Quick suggestions — focused on common improvement requests
const NOTE_KEYS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const;

const KNOWN_CODES = new Set(['notInLibrary', 'invalid', 'rateLimited']);

export function RemarkFormModal({ item, open, onClose, onSuccess }: RemarkFormModalProps) {
  const { t } = useLang();
  const viewer = useViewer();
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && typeof window !== 'undefined') {
      setNote('');
      setError(null);
      setLoading(false);
    }
  }, [open]);

  async function handleSubmit() {
    setError(null);

    if (viewer.status !== 'in') {
      viewer.openLogin('request');
      return;
    }
    if (!note.trim()) {
      setError(t('hub.remark.noteRequired'));
      return;
    }
    if (note.trim().length < 5) {
      setError(t('hub.remark.noteMin'));
      return;
    }
    if (!item) return;

    setLoading(true);

    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem(GUEST_INFO_KEY) : null;
      let guestId: string | undefined;
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          guestId = parsed.guestId;
        } catch {}
      }

      const res = await fetch('/api/remark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId,
          note: note.trim(),
          tmdbId: item.id,
          mediaType: item.mediaType,
          title: item.title || item.name,
          posterPath: item.posterPath,
          releaseDate: item.releaseDate || item.firstAirDate,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setLoading(false);
        viewer.openLogin('request');
        return;
      }

      if (!res.ok) {
        setError(
          typeof data.code === 'string' && KNOWN_CODES.has(data.code) ? t(`hub.remark.err.${data.code}`) : t('hub.remark.failed')
        );
        setLoading(false);
        return;
      }

      localStorage.setItem(
        GUEST_INFO_KEY,
        JSON.stringify({ name: viewer.name ?? '', guestId: data.guestId })
      );

      onSuccess();
    } catch (err) {
      setError(t('hub.remark.network'));
      setLoading(false);
    }
  }

  function applySuggestion(value: string) {
    setNote(value);
  }

  if (!item) return null;

  return (
    <HubDialog open={open} onClose={onClose} labelledBy="rq-remark-title">
      <div className="p-5">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <p className="mb-1 text-xs font-medium text-rq-accent">
            {t('hub.remark.title')}
          </p>
          <h2 id="rq-remark-title" className="rq-h2">
            {item.title || item.name}
          </h2>
          <p className="mt-0.5 text-xs text-rq-muted">
            {t('hub.remark.sub')}
          </p>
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

      {viewer.status !== 'in' ? (
        <SignInGate />
      ) : (
      <div className="space-y-3">
        <ViewerNameField />

        <div>
          <label htmlFor="rq-remark-note" className="rq-small mb-2 block text-rq-muted">
            {t('hub.remark.label')} <span className="text-rq-red" aria-hidden="true">*</span>
          </label>
          <textarea
            id="rq-remark-note"
            required
            aria-describedby="rq-remark-note-count"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('hub.remark.notePh')}
            className="rq-input w-full resize-none"
            maxLength={200}
            rows={3}
            autoFocus
          />
          <p id="rq-remark-note-count" className="mt-1 text-right text-xs text-rq-muted">
            <span aria-hidden="true">{note.length}/200</span>
            <span className="sr-only">{t('hub.form.noteCount', { n: note.length })}</span>
          </p>

          {/* Quick suggestions */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {NOTE_KEYS.map((k) => (
              <button
                type="button"
                key={k}
                onClick={() => applySuggestion(t(`hub.remark.${k}v`))}
                className="rounded-rq bg-rq-raised px-3 min-h-10 pointer-coarse:min-h-11 inline-flex items-center text-xs text-rq-muted transition-colors hover:bg-[#2e2e33] hover:text-white"
              >
                {t(`hub.remark.${k}`)}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-rq bg-rq-raised p-3">
            <Icons.AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rq-red" aria-hidden="true" />
            <p className="rq-small text-white">{error}</p>
          </div>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading}
          className="rq-btn rq-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('hub.remark.sending')}
            </span>
          ) : (
            t('hub.remark.send')
          )}
        </button>

        <p className="text-center text-xs text-rq-muted">
          {t('hub.remark.foot')}
        </p>
      </div>
      )}
      </div>
    </HubDialog>
  );
}
