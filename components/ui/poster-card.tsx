/**
 * Poster Card — the main component for displaying films/series
 * Automatically handles the status badge (In Library, Downloading, Pending, etc.)
 * Click to open the detail modal.
 */
'use client';

import Image from 'next/image';
import { cn, tmdbImage, getYear, jellyseerrStatusLabel } from '@/lib/utils';
import { Icons } from './icons';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { useLang } from '@/components/connections/lang-provider';
import { useRequested } from '@/lib/hooks/use-requested';

export type PosterMarker = 'none' | 'ready' | 'progress';

interface PosterCardProps {
  item: JellyseerrMediaItem;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  showProgress?: boolean;
  progress?: number; // 0-100, if currently downloading
  /**
   * 'v1' (default) is the current Hub poster with its colour badges, unchanged.
   * 'v2' (IA stage 2) drops the badges for at most one marker, set by the caller per scope.
   */
  variant?: 'v1' | 'v2';
  /** v2 only: ready = green check disc bottom-left; progress = 3px accent bar along the bottom edge */
  marker?: PosterMarker;
  /** v2 only: words for the marker (screen readers); defaults to Ready to watch / Request progress */
  markerLabel?: string;
  /** v2 only: show the pointer-only "Request" hint on hover/focus (titles not on Surflix) */
  requestHint?: boolean;
  /** v2 only: poster URL override (e.g. a Jellyfin poster for titles on Surflix) */
  posterSrc?: string | null;
  /**
   * v2 only: the title page (`/title/{type}/{id}`). The card becomes a real link, so middle-click,
   * ⌘/Ctrl-click, long-press and no-JS reach the page; a plain left-click (or Enter) still runs `onClick`
   * (the quick-look), as before (TITLE-PAGE-PLAN §1.5).
   */
  href?: string;
  /**
   * v2 only: a control drawn over the poster's top-right corner (e.g. the Watch later toggle). It is a
   * sibling of the card link/button, never nested in it, so it keeps its own click and tab stop (after
   * the card). Without it the DOM is exactly as before.
   */
  action?: React.ReactNode;
}

export function PosterCard(props: PosterCardProps) {
  if (props.variant === 'v2') return <PosterCardV2 {...props} />;
  return <PosterCardV1 {...props} />;
}

function PosterCardV1({ item, onClick, size = 'md', showProgress, progress }: PosterCardProps) {
  const { t } = useLang();
  const title = item.title || item.name || 'Untitled';
  const date = item.releaseDate || item.firstAirDate;
  const year = getYear(date);
  const poster = tmdbImage(item.posterPath, 'w342');
  const rating = item.voteAverage ? item.voteAverage.toFixed(1) : null;
  const jsStatus = jellyseerrStatusLabel(item.mediaInfo?.status).variant;
  // just requested from this browser: show "Requested" at once (the server agrees after a reload)
  const justRequested = useRequested(item.mediaType, item.id);
  const variant = jsStatus === 'none' && justRequested ? 'pending' : jsStatus;

  // No card is dimmed: a badge carries every state (In Surflix / Downloading / Requested), so captions
  // keep full contrast and nothing reads as disabled.
  return (
    <button type="button" onClick={onClick} className="group text-left">
      <div
        className={cn(
          'relative overflow-hidden rounded-rq bg-rq-surface transition-transform group-hover:scale-[1.02] group-active:scale-[0.98]',
          'aspect-2/3'
        )}
      >
        {poster ? (
          <Image
            src={poster}
            alt={title}
            fill
            className="object-cover"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 200px"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-rq-surface">
            <Icons.Film className="h-8 w-8 text-white/15" />
          </div>
        )}

        {/* Status badge top-right */}
        {variant === 'available' && (
          <div className="absolute left-2 top-2 rq-badge rq-badge-available">
            <Icons.Check className="h-2.5 w-2.5" />
            <span>{t('hub.poster.inSurflix')}</span>
          </div>
        )}
        {variant === 'processing' && !showProgress && (
          <div className="absolute left-2 top-2 rq-badge rq-badge-processing">
            <Icons.Download className="h-2.5 w-2.5" />
            <span>{t('hub.poster.downloading')}</span>
          </div>
        )}
        {variant === 'pending' && (
          <div className="absolute left-2 top-2 rq-badge rq-badge-pending">
            <Icons.Clock className="h-2.5 w-2.5" />
            <span>{t('hub.poster.pending')}</span>
          </div>
        )}

        {/* Progress overlay (for downloading) */}
        {showProgress && progress !== undefined && (
          <div className="absolute inset-x-0 bottom-0 bg-rq-bg/90 p-2">
            <div className="rq-badge rq-badge-processing mb-1.5">
              <Icons.Download className="h-2.5 w-2.5" />
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-1 overflow-hidden rounded-rq bg-white/20">
              <div
                className="h-full bg-rq-accent transition-[width]"
                style={{ width: `${Math.min(100, progress)}%` }}
              />
            </div>
          </div>
        )}

        {/* Request hint (bottom-right, subtle) */}
        {variant === 'none' && (
          <div className="absolute bottom-2 right-2 hidden items-center gap-1 rounded-rq bg-rq-accent px-2 py-1 text-xs font-medium text-rq-bg group-hover:flex">
            <Icons.Plus className="h-3 w-3" />
            <span>{t('hub.poster.request')}</span>
          </div>
        )}
      </div>

      <div className="mt-2">
        <p className="rq-small line-clamp-1 font-medium text-white">
          {title}
        </p>
        <p className="mt-0.5 text-xs text-rq-muted">
          {year}
          {item.mediaType === 'tv' && ` · ${t('hub.poster.series')}`}
          {rating && (
              <>
                {' · '}
                <Icons.Star className="-mt-0.5 inline h-3 w-3 fill-current" /> {rating}
              </>
            )}
        </p>
      </div>
    </button>
  );
}

/**
 * IA stage 2 poster (CREATIVE-DIRECTION §3 "Poster markers", REVAMP-REVIEW B6/I1):
 * - at most one marker: the ready disc (2px bg ring) or the progress bar (1px bg line above it);
 * - no rating, no colour badges; caption = title (one line, ellipsis) then year · type;
 * - missing art = a surface tile with the title, never a broken-image icon;
 * - the "Request" hint shows only on hover-capable pointers and on keyboard focus.
 * Styles: `.rq2-poster*` in app/(guest)/request.css.
 */
function PosterCardV2(props: PosterCardProps) {
  const card = <PosterCardV2Body {...props} />;
  if (!props.action) return card;
  return (
    <div className="rq2-poster-slot">
      {card}
      {props.action}
    </div>
  );
}

function PosterCardV2Body({ item, onClick, marker = 'none', markerLabel, requestHint, posterSrc, progress, href }: PosterCardProps) {
  const { t } = useLang();
  const title = item.title || item.name || 'Untitled';
  const year = getYear(item.releaseDate || item.firstAirDate);
  const poster = posterSrc !== undefined ? posterSrc : tmdbImage(item.posterPath, 'w342');
  const type = item.mediaType === 'tv' ? t('hub.poster.series') : t('hub.poster.movie');
  const words =
    markerLabel ?? (marker === 'ready' ? t('hub.status.AVAILABLE') : marker === 'progress' ? t('hub.track.label') : '');
  const fill = progress === undefined ? 100 : Math.max(0, Math.min(100, progress));

  const body = (
    <>
      <span className="rq2-poster-art">
        {poster ? (
          <Image
            src={poster}
            alt=""
            fill
            className="rq2-poster-img"
            // an override is a Jellyfin poster URL, already sized by the server (?maxWidth)
            unoptimized={posterSrc !== undefined}
            sizes="(max-width: 519px) 50vw, (max-width: 767px) 33vw, (max-width: 959px) 25vw, 200px"
          />
        ) : (
          <span className="rq2-poster-missing" aria-hidden="true">{title}</span>
        )}
        {marker === 'ready' && (
          <span className="rq2-marker-ready" aria-hidden="true">
            <Icons.Check className="rq2-marker-ready-icon" />
          </span>
        )}
        {marker === 'progress' && (
          <span className="rq2-marker-bar" aria-hidden="true">
            <span className="rq2-marker-bar-fill" style={{ width: `${fill}%` }} />
          </span>
        )}
        {marker === 'none' && requestHint && (
          <span className="rq2-poster-hint" aria-hidden="true">
            <Icons.Plus className="rq2-poster-hint-icon" />
            {t('hub.poster.request')}
          </span>
        )}
      </span>
      <span className="rq2-poster-title">{title}</span>
      <span className="rq2-poster-meta">
        {year ? `${year} · ${type}` : type}
        {words && <span className="sr-only"> · {words}</span>}
        {marker === 'none' && requestHint && <span className="sr-only"> · {t('hub.status.NONE')}</span>}
      </span>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        className="rq2-poster"
        onClick={(e) => {
          // only a plain primary click opens the quick-look; anything else is the browser's link
          if (!onClick || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          onClick();
        }}
        onKeyDown={(e) => {
          // keep the old button's Space activation (Enter already arrives as a plain click)
          if (e.key !== ' ' || !onClick) return;
          e.preventDefault();
          onClick();
        }}
      >
        {body}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className="rq2-poster">
      {body}
    </button>
  );
}
