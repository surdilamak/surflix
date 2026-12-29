/**
 * Home Page (/), v1 (legacy) — Request-first with library stats + upcoming section.
 * Moved unchanged from app/(guest)/page.tsx for IA stage 2 (T15); rendered while the nav flag is off.
 * Deleted at cleanup (T21).
 *
 * Deep link: /?open=<movie|tv>:<tmdbId> opens that title's detail modal (used by inbox notifications and
 * pushes, see .planning/api/API-CONTRACT.md), then the param is removed from the URL.
 */
'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { PosterCard } from '@/components/ui/poster-card';
import { DetailModal } from '@/components/ui/detail-modal';
import { SectionError } from '@/components/ui/section-error';
import { RequestFormModal } from '@/components/ui/request-form-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { Toast } from '@/components/ui/toast';
import { PosterGridSkeleton } from '@/components/ui/skeleton';
import { QuickFilterChips } from '@/components/ui/quick-filter-chips';
import { Icons } from '@/components/ui/icons';
import { useLang } from '@/components/connections/lang-provider';

interface MostRequestedItem extends JellyseerrMediaItem {
  requestCount?: number;
}

/** Titles kept per home row: enough to fill the widest row in request.css (.rq-posters, 14 columns). */
const ROW_MAX = 14;

interface LibraryStats {
  moviesCount: number;
  seriesCount: number;
}

export default function HomeLegacy() {
  const router = useRouter();
  const { t } = useLang();

  const [query, setQuery] = useState('');
  // set when Search is tried with fewer than 2 letters; the hint shows until the query is long enough
  const [triedShort, setTriedShort] = useState(false);
  const [guestName, setGuestName] = useState<string | null>(null);

  const [trending, setTrending] = useState<JellyseerrMediaItem[]>([]);
  const [mostRequested, setMostRequested] = useState<MostRequestedItem[]>([]);
  const [upcoming, setUpcoming] = useState<JellyseerrMediaItem[]>([]);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const [loadingUpcoming, setLoadingUpcoming] = useState(true);
  const [trendingError, setTrendingError] = useState(false);
  const [upcomingError, setUpcomingError] = useState(false);

  const [selectedItem, setSelectedItem] = useState<JellyseerrMediaItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error'; action?: { label: string; href: string } } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('surflix_guest_info');
      if (saved) {
        try {
          const { name } = JSON.parse(saved);
          if (name) setGuestName(name);
        } catch {}
      }
    }
    loadTrending();
    loadMostRequested();
    loadStats();
    loadUpcoming();
  }, []);

  async function loadTrending() {
    setLoadingTrending(true);
    setTrendingError(false);
    try {
      const res = await fetch('/api/trending?page=1');
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setTrending((data.results || []).slice(0, ROW_MAX));
    } catch {
      setTrending([]);
      setTrendingError(true);
    } finally {
      setLoadingTrending(false);
    }
  }

  async function loadMostRequested() {
    try {
      const res = await fetch('/api/most-requested');
      if (res.ok) {
        const data = await res.json();
        setMostRequested(data.results || []);
      }
    } catch {}
  }

  async function loadUpcoming() {
    setLoadingUpcoming(true);
    setUpcomingError(false);
    try {
      const res = await fetch('/api/upcoming');
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setUpcoming((data.results || []).slice(0, ROW_MAX));
    } catch {
      setUpcoming([]);
      setUpcomingError(true);
    } finally {
      setLoadingUpcoming(false);
    }
  }

  async function loadStats() {
    try {
      const res = await fetch('/api/library-stats');
      if (res.ok) {
        const data = await res.json();
        setStats({ moviesCount: data.moviesCount, seriesCount: data.seriesCount });
      }
    } catch {}
  }

  function handleSearchSubmit() {
    if (query.trim().length >= 2) {
      router.push(`/browse?q=${encodeURIComponent(query.trim())}`);
    } else {
      setTriedShort(true);
    }
  }

  async function openFromLink(type: 'movie' | 'tv', id: number) {
    try {
      const res = await fetch(`/api/detail?type=${type}&id=${id}`);
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json();
      openDetail({
        id,
        mediaType: type,
        title: type === 'movie' ? d.title : undefined,
        name: type === 'tv' ? d.title : undefined,
        overview: d.overview,
        posterPath: d.posterPath,
        backdropPath: d.backdropPath,
        releaseDate: type === 'movie' ? d.releaseDate : undefined,
        firstAirDate: type === 'tv' ? d.releaseDate : undefined,
        voteAverage: d.voteAverage,
        mediaInfo: d.mediaInfo,
      });
    } catch {
      setToast({ message: t('hub.open.error'), variant: 'error' });
    }
  }

  function openDetail(item: JellyseerrMediaItem) {
    setSelectedItem(item);
    setDetailOpen(true);
  }

  function handleRequestClick(item: JellyseerrMediaItem) {
    setSelectedItem(item);
    setDetailOpen(false);
    setRequestOpen(true);
  }

  function handleRequestSuccess() {
    setRequestOpen(false);
    // the Toast closes itself (longer while it carries the Track it link)
    setToast({ message: t('hub.toast.requestSent'), variant: 'success', action: { label: t('hub.toast.track'), href: '/requests' } });
    setTimeout(loadMostRequested, 1500);
  }

  function handleRemarkClick(item: JellyseerrMediaItem) {
    setSelectedItem(item);
    setDetailOpen(false);
    setRemarkOpen(true);
  }

  function handleRemarkSuccess() {
    setRemarkOpen(false);
    setToast({ message: t('hub.toast.noteSent'), variant: 'success' });
    setTimeout(() => setToast(null), 4500);
  }

  const showMinHint = triedShort && query.trim().length < 2;

  const greeting = guestName ? t('hub.home.hi', { name: guestName.split(' ')[0] }) : t('hub.home.title');
  const subtitle = guestName ? t('hub.home.subHi') : t('hub.home.sub');

  const hasStats = !!stats && (stats.moviesCount > 0 || stats.seriesCount > 0);

  // One full row per section (request.css .rq-posters--row); up to 14 titles so wide screens fill it
  const gridCls = 'rq-posters rq-posters--row';

  return (
    <>
      <div className="rq-wrap py-6 md:py-10">
        {/* Greeting + search + library size */}
        <div className="mb-10 grid gap-6 md:mb-12 md:grid-cols-12 md:gap-2">
          <div className={hasStats ? 'md:col-span-8' : 'md:col-span-12'}>
            <h1 className="rq-title">{greeting}</h1>
            <p className="rq-text mt-3 text-rq-muted">{subtitle}</p>

            <div className="relative mt-6">
              <Icons.Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-rq-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchSubmit()}
                placeholder={t('hub.search.placeholder')}
                aria-label={t('hub.search.label')}
                aria-describedby={showMinHint ? 'rq-search-min' : undefined}
                className="rq-input rq-input--search w-full placeholder:text-rq-muted"
              />
              <button
                type="button"
                onClick={handleSearchSubmit}
                // not `disabled`: a tap must still reach handleSearchSubmit so the hint can explain itself
                aria-disabled={query.trim().length < 2}
                className="rq-btn rq-btn-primary absolute right-1.5 top-1/2 min-h-11! -translate-y-1/2 gap-2"
              >
                {t('hub.search.go')}
                <Icons.ArrowRight className="h-4 w-4" />
              </button>
            </div>
            {/* one letter: say why Search is not doing anything instead of staying silent */}
            {showMinHint && (
              <p id="rq-search-min" className="rq-small mt-2 text-rq-muted">{t('hub.search.min')}</p>
            )}
          </div>

          {hasStats && stats && (
            <div className="grid grid-cols-2 gap-2 md:col-span-4">
              <div className="rq-tile flex items-center gap-3 p-3 md:flex-col md:items-start md:justify-between md:p-4">
                <Icons.Film className="h-5 w-5 text-rq-accent" />
                <div className="md:mt-4">
                  <p className="text-2xl font-semibold leading-none tracking-tight md:text-4xl">{stats.moviesCount.toLocaleString()}</p>
                  <p className="rq-small text-rq-muted">{t(stats.moviesCount === 1 ? 'hub.stat.movie' : 'hub.stat.movies')}</p>
                </div>
              </div>
              <div className="rq-tile flex items-center gap-3 p-3 md:flex-col md:items-start md:justify-between md:p-4">
                <Icons.Tv className="h-5 w-5 text-rq-accent" />
                <div className="md:mt-4">
                  <p className="text-2xl font-semibold leading-none tracking-tight md:text-4xl">{stats.seriesCount.toLocaleString()}</p>
                  <p className="rq-small text-rq-muted">{t('hub.stat.series')}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quick filter categories */}
        <section className="mb-10 md:mb-12" aria-labelledby="rq-cats">
          <h2 id="rq-cats" className="rq-h2 mb-3">{t('hub.cat.title')}</h2>
          <QuickFilterChips />
        </section>

        {/* Most Requested by Friends */}
        {mostRequested.length > 0 && (
          <section className="mb-10 md:mb-12">
            <h2 className="rq-h2 mb-3">{t('hub.sec.mostRequested')}</h2>
            <div className={gridCls}>
              {mostRequested.slice(0, ROW_MAX).map((item) => (
                <PosterCard key={`${item.mediaType}-${item.id}`} item={item} onClick={() => openDetail(item)} />
              ))}
            </div>
          </section>
        )}

        {/* Trending Section */}
        <section className="mb-10 md:mb-12">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="rq-h2">{t('hub.sec.trending')}</h2>
            <a href="/trending" className="rq-small inline-flex min-h-11 items-center gap-1 text-rq-muted hover:text-white">
              {t('hub.sec.seeAll')} <Icons.ArrowRight className="h-4 w-4" />
            </a>
          </div>
          {loadingTrending ? (
            <PosterGridSkeleton count={ROW_MAX} row />
          ) : trendingError ? (
            <SectionError onRetry={loadTrending} />
          ) : (
            <div className={gridCls}>
              {trending.map((item) => (
                <PosterCard key={`${item.mediaType}-${item.id}`} item={item} onClick={() => openDetail(item)} />
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Section */}
        {(loadingUpcoming || upcomingError || upcoming.length > 0) && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="rq-h2">{t('hub.sec.coming')}</h2>
              <span className="rq-small text-rq-muted">{t('hub.sec.notReleased')}</span>
            </div>
            {loadingUpcoming ? (
              <PosterGridSkeleton count={ROW_MAX} row />
            ) : upcomingError ? (
              <SectionError onRetry={loadUpcoming} />
            ) : (
              <div className={gridCls}>
                {upcoming.map((item) => (
                  <PosterCard key={`${item.mediaType}-${item.id}`} item={item} onClick={() => openDetail(item)} />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <Suspense fallback={null}>
        <OpenParam onOpen={openFromLink} />
      </Suspense>
      <DetailModal
        item={selectedItem}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        onRequest={handleRequestClick}
        onRequestImprovement={handleRemarkClick}
      />
      <RequestFormModal item={selectedItem} open={requestOpen} onClose={() => setRequestOpen(false)} onSuccess={handleRequestSuccess} />
      <RemarkFormModal item={selectedItem} open={remarkOpen} onClose={() => setRemarkOpen(false)} onSuccess={handleRemarkSuccess} />
      <Toast message={toast?.message || ''} variant={toast?.variant} action={toast?.action} duration={toast?.action ? 8000 : 4500} open={!!toast} onClose={() => setToast(null)} />
    </>
  );
}

/** Reads ?open=<movie|tv>:<id> once per value, hands it to the page, then drops it from the URL. */
function OpenParam({ onOpen }: { onOpen: (type: 'movie' | 'tv', id: number) => void }) {
  const params = useSearchParams();
  const value = params.get('open');
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!value) {
      handled.current = null; // the param was cleaned up; the same link may be followed again later
      return;
    }
    if (handled.current === value) return;
    handled.current = value;
    const m = /^(movie|tv):(\d+)$/.exec(value);
    const url = new URL(window.location.href);
    url.searchParams.delete('open');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (m) onOpen(m[1] as 'movie' | 'tv', Number(m[2]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return null;
}
