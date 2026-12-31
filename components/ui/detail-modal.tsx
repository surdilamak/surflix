/**
 * Detail Modal v6: native <dialog> (HubDialog) so it is a real modal for keyboard and screen readers
 * (focus trap, Escape, focus return, labelled by the title).
 * - Phones (< 768px): bottom sheet. Larger: centered. Both are pure CSS (request.css .rq-dialog--sheet).
 * - The primary action follows useTitleState: Play ↗ / You requested this / Notify me / Downloading /
 *   Already requested / Request.
 * - With ONE_DOMAIN (title page, stage 3 wave 4): the title is a link to `/title/{type}/{id}` and the
 *   status tile ends with an "Open page" Text button (Dimas C3), so one click reaches the page.
 */
'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { tmdbImage, getYear } from '@/lib/utils';
import { useTitleState } from '@/lib/hooks/use-title-state';
import { WatchLink } from '@/components/connections/watch-link';
import { Icons } from './icons';
import { HubDialog } from './hub-dialog';
import { FollowButton } from './follow-button';
import { ReferenceSection } from '@/components/connections/reference-section';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { GetAccessButton } from '@/components/get-access-dialog';
import { markReadySeen } from '@/lib/hooks/use-account-summary';
import { ArrowUpRight, Lock } from 'lucide-react';

interface DetailModalProps {
  item: JellyseerrMediaItem | null;
  open: boolean;
  onClose: () => void;
  onRequest: (item: JellyseerrMediaItem) => void;
  // Optional — if passed, the "Request Improvement" button shows for films that are
  // already AVAILABLE/PROCESSING (e.g. asking for Indonesian subtitles, replacing a bad file).
  onRequestImprovement?: (item: JellyseerrMediaItem) => void;
}

interface DetailData {
  director?: string | null;
  creators?: string[] | null;
  cast?: Array<{ name: string; character: string; profilePath?: string }>;
  genres?: string[];
  runtime?: number;
  productionCompanies?: string[];
  networks?: string[];
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  tagline?: string;
  overview?: string;
  backdropPath?: string;
  releaseDate?: string;
  voteAverage?: number;
  /** IA v3 house rule: made in Indonesia, cannot be requested (GET /api/detail, one-domain wave 2) */
  houseRuleBlocked?: boolean;
}

export function DetailModal({ item, open, onClose, onRequest, onRequestImprovement }: DetailModalProps) {
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Fetch metadata when modal opens
  useEffect(() => {
    if (!item || !open) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    fetch(`/api/detail?type=${item.mediaType}&id=${item.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setDetail(data);
      })
      .catch(() => {})
      .finally(() => setLoadingDetail(false));
  }, [item, open]);

  if (!item) return null;

  // Callers that only know the title (e.g. /library from the snapshot) get backdrop, overview, date
  // and rating from /api/detail once it arrives.
  const title = item.title || item.name || 'Untitled';
  const date = detail?.releaseDate || item.releaseDate || item.firstAirDate;
  const year = getYear(date);
  const backdrop = tmdbImage(item.backdropPath || detail?.backdropPath, 'w780');
  const vote = item.voteAverage || detail?.voteAverage;
  const rating = vote ? vote.toFixed(1) : null;

  return (
    <HubDialog open={open} onClose={onClose} labelledBy="rq-detail-title" size="wide" sheet>
      <ModalContent
        item={item}
        title={title}
        year={year}
        backdrop={backdrop}
        rating={rating}
        overview={item.overview || detail?.overview}
        open={open}
        onClose={onClose}
        onRequest={onRequest}
        onRequestImprovement={onRequestImprovement}
        detail={detail}
        loadingDetail={loadingDetail}
      />
    </HubDialog>
  );
}

function ModalContent({
  item,
  title,
  year,
  backdrop,
  rating,
  overview,
  open,
  onClose,
  onRequest,
  onRequestImprovement,
  detail,
  loadingDetail,
}: any) {
  const { t } = useLang();
  const { state, base, watchHref, playHref, handoff, following, setFollowing, recheck } = useTitleState(item, open);
  const isAvailable = state === 'available';
  const isProcessing = state === 'processing';
  // downloading in Jellyseerr, whichever button is shown (Request improvement stays offered)
  const isDownloading = base === 'processing';
  const viewer = useViewerOptional();
  const one = useOneDomain();
  const signedOut = viewer?.status === 'out';
  // the title page exists only with ONE_DOMAIN (TITLE-PAGE-PLAN §1.3)
  const pageHref = one && (item.mediaType === 'movie' || item.mediaType === 'tv') ? `/title/${item.mediaType}/${item.id}` : null;
  const openPage = pageHref ? (
    <Link href={pageHref} className="rq-btn rq3-textbtn">
      {t('hub.title.openPage')}
    </Link>
  ) : null;
  // IA v3: a signed-in viewer opening a ready title has seen it (clears the account dot)
  useEffect(() => {
    if (one && open && isAvailable && viewer?.status === 'in' && (item.mediaType === 'movie' || item.mediaType === 'tv')) {
      markReadySeen({ tmdbId: item.id, mediaType: item.mediaType });
    }
  }, [one, open, isAvailable, viewer?.status, item.id, item.mediaType]);

  /**
   * IA v3 (ONE_DOMAIN) quick-look states (Figma 132:216): the lock comes first, one reason, one accent.
   *  - house rule (made in Indonesia), signed in or out: the reason, no button (F18)
   *  - signed out, on Surflix: "Account needed", Sign in (accent), Get access (text) (F1)
   *  - signed out, not on Surflix: "Not on Surflix yet", Sign in to request (accent), Get access (text);
   *    after sign-in the request form opens on the same URL (F3)
   */
  let v3Block: React.ReactNode = null;
  if (one && !isAvailable && detail?.houseRuleBlocked) {
    v3Block = (
      <div className="rq3-ql-tile">
        <p className="rq3-ql-tile-h">{t('hub.form.houseRuleBlocked.title')}</p>
        <p className="rq3-ql-tile-line">{t('hub.form.houseRuleBlocked.body')}</p>
        {openPage && <div className="rq3-ql-actions">{openPage}</div>}
      </div>
    );
  } else if (one && signedOut && isAvailable) {
    v3Block = (
      <div className="rq3-ql-tile">
        <p className="rq3-ql-tile-h">
          <Lock aria-hidden="true" />
          {t('hub.ql.chip.account')}
        </p>
        <p className="rq3-ql-tile-line">{t('hub.ql.onSurflix.line')}</p>
        <div className="rq3-ql-actions">
          <button type="button" className="rq-btn rq-btn-primary" onClick={() => viewer?.openLogin('watch')}>
            {t('viewer.signinShort')}
          </button>
          <GetAccessButton className="rq-btn rq3-textbtn" />
          {openPage}
        </div>
      </div>
    );
  } else if (one && signedOut && state === 'none') {
    v3Block = (
      <div className="rq3-ql-tile">
        <p className="rq3-ql-tile-h">{t('hub.ql.missing.title')}</p>
        <p className="rq3-ql-tile-line">{t('hub.ql.missing.line')}</p>
        <div className="rq3-ql-actions">
          <button
            type="button"
            className="rq-btn rq-btn-primary"
            onClick={() => {
              // come back to this URL with the request form open (?open=…&request=1), never to Home
              const u = new URL(window.location.href);
              u.searchParams.set('open', `${item.mediaType}:${item.id}`);
              u.searchParams.set('request', '1');
              viewer?.openLogin('request', { next: u.pathname + u.search, onSuccess: () => onRequest(item) });
            }}
          >
            {t('hub.ql.signinRequest')}
          </button>
          <GetAccessButton className="rq-btn rq3-textbtn" />
          {openPage}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative h-[180px] md:h-[220px]">
        {backdrop ? (
          <Image src={backdrop} alt="" fill className="object-cover" sizes="(max-width: 768px) 100vw, 672px" />
        ) : (
          <div className="h-full w-full bg-rq-raised" />
        )}

        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-rq bg-rq-bg/80 text-white transition-colors hover:bg-rq-bg"
          aria-label={t('hub.detail.close')}
        >
          <Icons.X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 md:p-5">
        <div>
          <h2 id="rq-detail-title" className="rq-h2 text-2xl!">
            {pageHref ? (
              <Link href={pageHref} className="underline-offset-4 hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
          {detail?.tagline && (
            <p className="rq-small mt-1 text-rq-muted">{detail.tagline}</p>
          )}
          <p className="rq-small mt-1 text-rq-muted">
            {year} · {item.mediaType === 'movie' ? t('hub.type.movie') : t('hub.poster.series')}
            {detail?.runtime && ` · ${formatRuntime(detail.runtime)}`}
            {rating && (
              <>
                {' · '}
                <Icons.Star className="-mt-0.5 inline h-3 w-3 fill-current" /> {rating}
              </>
            )}
          </p>
        </div>
        {v3Block ?? (
        <div className="flex flex-col gap-2">
          {isAvailable && viewer?.status === 'in' && handoff ? (
            // handoff Play (lib/play-link.ts): same tab, back to the page under this quick look
            <a href={playHref} className="rq-btn rq-btn-primary w-full" aria-label={t('hub.title.play.aria', { title })}>
              {t('hub.home3.play')}
            </a>
          ) : isAvailable && one && viewer?.status === 'in' ? (
            <a href={watchHref} target="_blank" rel="noopener" className="rq-btn rq-btn-primary w-full" aria-label={t('hub.home3.play.aria', { title })}>
              <span className="inline-flex items-center justify-center gap-1.5">
                {t('hub.home3.play')}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </a>
          ) : isAvailable ? (
            <WatchLink href={watchHref} className="rq-btn rq-btn-primary w-full" signInText={t('viewer.watchSignin')}>
              {/* D16.2: the same word as the title page, "Play ↗" (the arrow is an icon) */}
              <span className="inline-flex items-center justify-center gap-1.5">
                {t('hub.home3.play')}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </WatchLink>
          ) : state === 'mine' ? (
            <>
              <a href={one ? '/me/requests' : '/requests'} className="rq-btn rq-btn-secondary w-full" aria-describedby="rq-detail-mine">
                <span className="inline-flex items-center justify-center gap-1.5">
                  <Icons.Clock className="h-4 w-4" aria-hidden="true" />
                  {t('hub.follow.mine')}
                </span>
              </a>
              <p id="rq-detail-mine" className="rq-small text-center text-rq-muted">
                {t(one ? 'hub.follow.mineHint.v3' : 'hub.follow.mineHint')}
              </p>
            </>
          ) : state === 'follow' ? (
            <>
              <FollowButton
                tmdbId={item.id}
                mediaType={item.mediaType}
                title={title}
                posterPath={item.posterPath}
                following={following}
                onChange={setFollowing}
                onGone={recheck}
                describedBy="rq-detail-follow"
              />
              <p id="rq-detail-follow" className="rq-small text-center text-rq-muted">
                {t(following ? 'hub.follow.followingHint' : 'hub.follow.hint')}
              </p>
            </>
          ) : isProcessing ? (
            <button type="button" disabled className="rq-btn rq-btn-secondary w-full">
              <span className="inline-flex items-center justify-center gap-1.5">
                <Icons.Download className="h-4 w-4" aria-hidden="true" />
                {t('hub.detail.downloading')}
              </span>
            </button>
          ) : state === 'requested' ? (
            <>
              <button type="button" disabled className="rq-btn rq-btn-secondary w-full" aria-describedby="rq-detail-requested">
                <span className="inline-flex items-center justify-center gap-1.5">
                  <Icons.Clock className="h-4 w-4" aria-hidden="true" />
                  {t('hub.detail.requested')}
                </span>
              </button>
              <p id="rq-detail-requested" className="rq-small text-center text-rq-muted">
                {t('hub.detail.requestedHint')}
              </p>
            </>
          ) : state === 'checking' ? (
            <button type="button" disabled aria-busy="true" className="rq-btn rq-btn-secondary w-full">
              <Icons.Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span className="sr-only">{t('hub.detail.loading')}</span>
            </button>
          ) : (
            <button type="button" onClick={() => onRequest(item)} className="rq-btn rq-btn-primary w-full">
              <span className="inline-flex items-center justify-center gap-1.5">
                <Icons.Plus className="h-4 w-4" aria-hidden="true" />
                {t(item.mediaType === 'movie' ? 'hub.detail.requestMovie' : 'hub.detail.requestSeries')}
              </span>
            </button>
          )}

          {/* Secondary CTA: Request Improvement — for films that are already AVAILABLE/PROCESSING.
              Use case: asking for subtitles, quality complaints, missing episodes, etc. */}
          {(isAvailable || isDownloading) && onRequestImprovement && (
            <button
              type="button"
              onClick={() => onRequestImprovement(item)}
              className="rq-btn rq-btn-secondary w-full"
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                <Icons.MessageSquare className="h-4 w-4" />
                {t('hub.detail.improve')}
              </span>
            </button>
          )}
          {openPage}
        </div>
        )}

        {/* Link to the Reference portal — shown if this film has a reference map */}
        {(item.mediaType === 'movie' || item.mediaType === 'tv') && (
          <ReferenceSection
            key={`${item.mediaType}-${item.id}`}
            tmdbId={item.id}
            mediaType={item.mediaType}
          />
        )}

        {overview && (
          <p className="text-[13px] leading-relaxed text-white md:text-sm">{overview}</p>
        )}

        {detail?.genres && detail.genres.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {detail.genres.map((g: string) => (
              <span key={g} className="rounded-rq bg-rq-raised px-2.5 py-1.5 text-xs font-medium text-white">
                {g}
              </span>
            ))}
          </div>
        )}

        <div className="rounded-rq bg-rq-raised text-sm">
          {(detail?.director || detail?.creators) && (
            <MetadataRow
              label={item.mediaType === 'tv' ? t('hub.detail.creators') : t('hub.detail.director')}
              value={detail.director || detail.creators?.join(', ')}
            />
          )}
          {detail?.cast && detail.cast.length > 0 && (
            <MetadataRow
              label={t('hub.detail.cast')}
              value={detail.cast.map((c: any) => c.name).join(', ')}
            />
          )}
          {item.mediaType === 'tv' && detail?.numberOfSeasons !== undefined && (
            <MetadataRow
              label={t('hub.detail.seasons')}
              value={t(detail.numberOfSeasons === 1 ? 'hub.detail.seasonValue' : 'hub.detail.seasonsValue', { n: detail.numberOfSeasons, m: detail.numberOfEpisodes || '?' })}
            />
          )}
          {detail?.networks && detail.networks.length > 0 && (
            <MetadataRow label={t('hub.detail.network')} value={detail.networks.join(', ')} />
          )}
          {detail?.productionCompanies && detail.productionCompanies.length > 0 && item.mediaType === 'movie' && (
            <MetadataRow label={t('hub.detail.studio')} value={detail.productionCompanies.join(', ')} />
          )}
          <MetadataRow label={t('hub.detail.type')} value={item.mediaType === 'movie' ? t('hub.type.movie') : t('hub.type.tv')} />
          {year && <MetadataRow label={t('hub.detail.release')} value={year} />}
          {rating && <MetadataRow label={t('hub.detail.rating')} value={`${rating} / 10`} last />}
        </div>

        {loadingDetail && (
          <div className="flex items-center justify-center gap-2 text-xs text-rq-muted">
            <Icons.Loader2 className="h-3 w-3 animate-spin" />
            {t('hub.detail.loading')}
          </div>
        )}

        {/* a house-rule title has no request path, so no review footnote (QA M5) */}
        {state === 'none' && !(one && detail?.houseRuleBlocked) && (
          <div className="flex items-start gap-2 rounded-rq bg-rq-raised p-3">
            <Icons.Info className="mt-px h-4 w-4 shrink-0 text-rq-accent" />
            <p className="rq-small text-white">
              {t(one ? 'hub.detail.review.v3' : 'hub.detail.review')}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function MetadataRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <div className="flex justify-between px-3 py-3">
      <span className="shrink-0 text-rq-muted">{label}</span>
      <span className="ml-3 text-right font-medium leading-tight">{value}</span>
    </div>
  );
}

function formatRuntime(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}
