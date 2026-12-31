/**
 * Hero Banner — featured/trending #1 with backdrop image
 * Apple TV+ / Plex style
 *
 * The primary action uses the same title state as the detail modal (useTitleState): Watch for a title
 * already on Surflix, "Notify me" when someone else requested it, "You requested this" when the viewer did,
 * a disabled "Downloading" / "Already requested" while it is on its way outside Surflix, Request otherwise.
 */
'use client';

import Image from 'next/image';
import { tmdbImage, getYear } from '@/lib/utils';
import { Icons } from './icons';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { useLang } from '@/components/connections/lang-provider';
import { WatchLink } from '@/components/connections/watch-link';
import { useTitleState } from '@/lib/hooks/use-title-state';
import { FollowButton } from './follow-button';

interface HeroProps {
  item: JellyseerrMediaItem;
  rank?: number;
  onRequest?: () => void;
  onDetail?: () => void;
}

export function Hero({ item, rank = 1, onRequest, onDetail }: HeroProps) {
  const { t } = useLang();
  const title = item.title || item.name || 'Untitled';
  const date = item.releaseDate || item.firstAirDate;
  const year = getYear(date);
  const backdrop = tmdbImage(item.backdropPath, 'original');
  const rating = item.voteAverage ? item.voteAverage.toFixed(1) : null;
  const mediaTypeLabel = item.mediaType === 'movie' ? t('hub.type.movie') : t('hub.poster.series');
  const { state, watchHref, playHref, handoff, following, setFollowing, recheck } = useTitleState(item);

  return (
    <div className="relative h-[264px] w-full overflow-hidden rounded-rq md:h-[280px]">
      {/* Backdrop */}
      {backdrop ? (
        <Image
          src={backdrop}
          alt={title}
          fill
          priority
          className="object-cover"
          sizes="(max-width: 1280px) 100vw, 1232px"
        />
      ) : (
        <div className="h-full w-full bg-rq-surface" />
      )}

      {/* Gradient overlays */}
      <div className="absolute inset-0 bg-rq-bg/60" />

      {/* Content: rank, title, meta and actions as one block on the bottom edge. The rank used to sit in
          the top corner, which left an empty band between it and the title on wide screens (Arka N4).
          The title is an h2: the page's h1 is the stable "Trending" heading above the hero (UX-24). */}
      <div className="absolute inset-x-0 bottom-0 z-10 p-4 md:p-6">
        <div className="max-w-xl">
          <p className="rq-small mb-3 inline-flex items-center gap-1.5 rounded-rq bg-rq-raised px-3 py-1 font-medium text-white">
            <Icons.Flame className="h-3 w-3 text-rq-accent" aria-hidden="true" />
            <span>{t('hub.trending.rank', { n: rank })}</span>
          </p>
          <h2 className="mb-1 rq-title text-white">
            {title}
          </h2>
          <p className="rq-small mb-4 text-white/80">
            {year} · {mediaTypeLabel}
            {rating && (
              <>
                {' · '}
                <Icons.Star className="-mt-0.5 inline h-3 w-3 fill-current" /> {rating}
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {state === 'available' ? (
              <WatchLink
                href={handoff ? playHref : watchHref}
                className="rq-btn rq-btn-primary"
                signInText={t('viewer.watchSignin')}
                playTitle={title}
                playChildren={
                  <span className="flex items-center gap-1.5">
                    <Icons.Play className="h-4 w-4" aria-hidden="true" />
                    {t('hub.home3.play')}
                  </span>
                }
              >
                <span className="flex items-center gap-1.5">
                  <Icons.Play className="h-4 w-4" aria-hidden="true" />
                  {t('hub.detail.watch')}
                </span>
              </WatchLink>
            ) : state === 'mine' ? (
              <a href="/requests" className="rq-btn rq-btn-secondary">
                <span className="flex items-center gap-1.5">
                  <Icons.Clock className="h-4 w-4" aria-hidden="true" />
                  {t('hub.follow.mine')}
                </span>
              </a>
            ) : state === 'follow' && (item.mediaType === 'movie' || item.mediaType === 'tv') ? (
              <FollowButton
                layout="inline"
                tmdbId={item.id}
                mediaType={item.mediaType}
                title={title}
                posterPath={item.posterPath}
                following={following}
                onChange={setFollowing}
                onGone={recheck}
              />
            ) : state === 'processing' ? (
              <button type="button" disabled className="rq-btn rq-btn-secondary">
                <span className="flex items-center gap-1.5">
                  <Icons.Download className="h-4 w-4" aria-hidden="true" />
                  {t('hub.detail.downloading')}
                </span>
              </button>
            ) : state === 'requested' ? (
              <button type="button" disabled className="rq-btn rq-btn-secondary">
                <span className="flex items-center gap-1.5">
                  <Icons.Clock className="h-4 w-4" aria-hidden="true" />
                  {t('hub.detail.requested')}
                </span>
              </button>
            ) : state === 'checking' ? (
              <button type="button" disabled aria-busy="true" className="rq-btn rq-btn-secondary" style={{ minWidth: 120 }}>
                <Icons.Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span className="sr-only">{t('hub.detail.loading')}</span>
              </button>
            ) : (
              <button type="button" onClick={onRequest} className="rq-btn rq-btn-primary">
                <span className="flex items-center gap-1.5">
                  <Icons.Plus className="h-4 w-4" aria-hidden="true" />
                  {t('hub.poster.request')}
                </span>
              </button>
            )}
            <button type="button" onClick={onDetail} className="rq-btn rq-btn-secondary">
              <span className="flex items-center gap-1.5">
                <Icons.Info className="h-4 w-4" />
                {t('hub.trending.details')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
