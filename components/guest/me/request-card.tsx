/**
 * Request card (My Surflix, review S1): thumb · title · 2024 · Movie · status chip, then the status
 * track across the text column, then one action at the bottom right.
 *  - Ready / Partly ready → Watch ↗ (the card's one accent).
 *  - Declined → the admin's note and a "what now" line; the track stops at its step.
 *  - Delayed → the chip and its explanation line, no track (we don't know where it stalled).
 *  - Plain Ready shows no track (review T1), except when it turned ready while this page was open:
 *    then the track stays so its one celebratory fill can play.
 *  - No notify toggle on your own request (review H1). If push is off, in-flight cards offer the
 *    "Turn on pings" text button instead.
 */
'use client';

import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { StatusChip, type GuestStatus } from '@/components/ui/status-chip';
import { StatusTrack } from '@/components/ui/status-track';
import { getYear, tmdbImage } from '@/lib/utils';
import type { MyRequest } from '@/lib/hooks/use-my-requests';
import { isSameTabPlay } from '@/lib/play-link';

const KNOWN: GuestStatus[] = ['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING', 'PARTIALLY_AVAILABLE', 'AVAILABLE', 'REJECTED', 'FAILED'];
const IN_FLIGHT = new Set(['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING', 'PARTIALLY_AVAILABLE']);

export function RequestCard({
  request,
  watchHref,
  justReady,
  onTurnOnPings,
}: {
  request: MyRequest;
  /** where Watch ↗ goes: the title's Jellyfin page when known, else the Jellyfin home (watchHrefFor) */
  watchHref: string;
  /** it turned ready while the page was open: keep the track for the celebratory fill */
  justReady?: boolean;
  /** shown on in-flight cards only when push is off in this browser */
  onTurnOnPings?: () => void;
}) {
  const { t } = useLang();
  const status = (KNOWN as string[]).includes(request.status) ? (request.status as GuestStatus) : 'PENDING_ADMIN';
  const year = getYear(request.releaseDate ?? undefined);
  const type = request.mediaType === 'tv' ? t('hub.poster.series') : t('hub.poster.movie');
  const poster = tmdbImage(request.posterPath ?? undefined, 'w185');
  const ready = status === 'AVAILABLE' || status === 'PARTIALLY_AVAILABLE';
  const showTrack = IN_FLIGHT.has(status) || status === 'REJECTED' || (status === 'AVAILABLE' && justReady);

  return (
    <article className="rq2-rcard" aria-labelledby={`rq2-r-${request.id}`}>
      <div className="rq2-rcard-top">
        <div className="rq2-rcard-thumb">
          {poster ? (
            <Image src={poster} alt="" fill sizes="64px" className="object-cover" />
          ) : (
            <span className="rq2-rcard-missing" aria-hidden="true" />
          )}
        </div>
        <div className="rq2-rcard-main">
          <h3 id={`rq2-r-${request.id}`} className="rq2-rcard-title">{request.title}</h3>
          <p className="rq2-rcard-meta">{[year, type].filter(Boolean).join(' · ')}</p>
          <StatusChip status={status} className="mt-2" />
        </div>
      </div>
      {/* below the thumb on phones, under the text column from 768px (review S1) */}
      <div className="rq2-rcard-rest">
        {showTrack && <StatusTrack status={status} />}

        {status === 'FAILED' && <p className="rq2-small text-rq-muted">{t('hub.me.delayed.line')}</p>}
        {status === 'REJECTED' && (
          <div className="space-y-1">
            {request.adminNote && <p className="rq2-small text-white">{t('hub.requests.admin', { note: request.adminNote })}</p>}
            <p className="rq2-small text-rq-muted">{t('hub.me.declined.whatNow')}</p>
          </div>
        )}

        {(ready || (onTurnOnPings && IN_FLIGHT.has(status))) && (
          <div className="rq2-rcard-action">
            {ready && isSameTabPlay(watchHref) ? (
              // handoff Play (lib/play-link.ts): same tab, named "Play {title}", no ↗
              <a href={watchHref} className="rq-btn rq-btn-primary" aria-label={t('hub.title.play.aria', { title: request.title })}>
                {t('hub.home3.play')}
              </a>
            ) : ready ? (
              <a href={watchHref} target="_blank" rel="noopener" className="rq-btn rq-btn-primary" aria-label={`${t('nav.watch')}: ${request.title} ${t('pb.newTab')}`}>
                {t('nav.watch')}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : (
              <button type="button" className="rq2-textbtn rq2-textbtn--edge-r" onClick={onTurnOnPings}>
                {t('hub.me.turnOnPings')}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
