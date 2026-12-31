/**
 * Feature card (IA stage 2, Home "Ready for you"; CREATIVE-DIRECTION §4.1): one title you requested
 * or followed that is ready, with its TMDB backdrop and Watch ↗ as the screen's single accent.
 *
 *  - From 768px: the backdrop fills the card (w1280 source), with the one allowed scrim: from the left
 *    and from the bottom into `bg`, so the words never sit on the bright part. Words bottom-left.
 *  - Phones: the backdrop on top (16:9, the optimizer serves ~w780), a bottom scrim into the tile,
 *    the words and the button below it, so Watch ↗ stays above the tab bar on a 390×844 screen.
 *  - No backdrop known: a plain tile with the poster thumb, same words and button.
 * The image box has a fixed aspect ratio, so nothing shifts while it loads.
 */
'use client';

import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { tmdbImage } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';
import { isSameTabPlay } from '@/lib/play-link';

export function FeatureCard({
  title,
  meta,
  line,
  backdropPath,
  posterPath,
  watchHref,
  watchLabel,
  watchAria,
  onDetails,
  onWatch,
}: {
  title: string;
  /** "2024 · Movie" (review H4: the same order everywhere) */
  meta: string;
  /** why it is here: "You requested this" / "You asked to hear when it was ready" (IA v3: none, F9) */
  line?: string;
  backdropPath: string | null;
  posterPath: string | null;
  watchHref: string;
  watchLabel: string;
  watchAria: string;
  /** opens the title's details (the title is a button) */
  onDetails?: () => void;
  /** IA v3: called when Play is pressed (marks the ready title as seen) */
  onWatch?: () => void;
}) {
  const { t } = useLang();
  const backdrop = tmdbImage(backdropPath, 'w1280');
  const poster = tmdbImage(posterPath, 'w342');

  const words = (
    <div className="rq2-feature-words">
      {onDetails ? (
        <button type="button" className="rq2-feature-title" onClick={onDetails}>
          {title}
        </button>
      ) : (
        <p className="rq2-feature-title">{title}</p>
      )}
      <p className="rq2-feature-meta">{meta}</p>
      {line && <p className="rq2-feature-line">{line}</p>}
      {isSameTabPlay(watchHref) ? (
        // handoff Play (lib/play-link.ts): same tab, so closing the player comes back here
        <a href={watchHref} className="rq-btn rq-btn-primary rq2-feature-watch" aria-label={t('hub.title.play.aria', { title })} onClick={onWatch}>
          {t('hub.home3.play')}
        </a>
      ) : (
        <a href={watchHref} target="_blank" rel="noopener" className="rq-btn rq-btn-primary rq2-feature-watch" aria-label={watchAria} onClick={onWatch}>
          {watchLabel}
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
    </div>
  );

  if (!backdrop) {
    return (
      <div className="rq2-feature rq2-feature--plain">
        <div className="rq2-feature-thumb">
          {poster && <Image src={poster} alt="" fill sizes="96px" className="object-cover" />}
        </div>
        {words}
      </div>
    );
  }

  return (
    <div className="rq2-feature">
      <div className="rq2-feature-art">
        <Image src={backdrop} alt="" fill priority sizes="(min-width: 1280px) 1280px, 100vw" className="rq2-feature-img" />
        <span className="rq2-feature-scrim" aria-hidden="true" />
      </div>
      {words}
    </div>
  );
}
