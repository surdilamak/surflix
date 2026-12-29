/**
 * Home v2 (IA stage 2, S2-09; CREATIVE-DIRECTION §4.1): a launcher, not a pitch.
 *
 * Sections, picked by data (plan D2: the same rules signed in or out; a signed-out cookie guest has
 * this browser's guestId):
 *  1. Ready for you: one feature card for the newest title that turned ready in the last 14 days, from
 *     your own AVAILABLE requests or (signed in) a follow that pinged you (`notifiedAt`, state ready).
 *  2. Your requests: a strip of your open requests, each with its status track (no notify toggle,
 *     review H1). It leads when nothing is ready.
 *  3. New on Surflix: one poster rail (GET /api/browse?scope=on&sort=new&limit=14).
 *  4. Trending, not on Surflix yet (scope=missing&sort=trending): signed out, or with no requests yet
 *     (the brand-new member), so the page always offers something to request.
 * The greeting ("Evening, Rina") sits 8px above the first heading, only when a name is known (H2).
 * Signed out: one line, "Have an account? Sign in · No account yet? Get access".
 * "Menus moved" note for 14 days after NAV_SWITCH_DATE (shown before the switch, for opt-in testers).
 *
 * States: each region shows its own skeleton after 300ms and its own inline error + Retry.
 * Keeps the `?open=<movie|tv>:<tmdbId>` deep link, DetailModal, RequestFormModal (inline result) and
 * RemarkFormModal, as the v1 Home did.
 *
 * APIs: /api/requests/by-guest (via useMyRequests), /api/follow (GET), /api/browse, /api/detail
 * (.planning/api/API-CONTRACT.md, IA stage 2).
 */
'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { posterUrl } from '@/lib/jellyfin';
import { getYear } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { IN_FLIGHT_STATUSES, progressOf, useMyRequests, watchHrefFor, type MyRequest } from '@/lib/hooks/use-my-requests';
import { PosterCard } from '@/components/ui/poster-card';
import { DetailModal } from '@/components/ui/detail-modal';
import { RequestFormModal } from '@/components/ui/request-form-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { Toast } from '@/components/ui/toast';
import { GetAccessButton } from '@/components/get-access-dialog';
import { RequestCard } from '@/components/guest/me/request-card';
import { toMediaItem, type BrowseItem } from '@/components/guest/browse-view';
import { FeatureCard } from './feature-card';
import { SectionHeader } from './section-header';

/**
 * The day NAV_V2 is switched on for everyone (T20, YYYY-MM-DD). The "Menus moved" note shows for 14
 * days after it. Empty = not switched yet: the note shows, so opt-in testers see it.
 */
export const NAV_SWITCH_DATE = '2026-12-29';
const MOVED_DAYS = 14;
const READY_DAYS = 14;
const DAY = 86_400_000;
const MOVED_KEY = 'surflix_moved_note';

interface FollowItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string | null;
  notifiedAt: string | null;
  state: string;
  jellyfinId?: string | null;
}

interface Feature {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: string;
  posterPath: string | null;
  backdropPath: string | null;
  jellyfinId: string | null;
  at: number;
  why: 'mine' | 'followed';
  requestId?: string;
}

export type Rail = { status: 'loading' | 'ready' | 'error'; items: BrowseItem[] };

/** One poster rail from /api/browse; `url` null = not needed on this page. */
export function useRail(url: string | null): Rail & { retry: () => void } {
  const [rail, setRail] = useState<Rail>({ status: 'loading', items: [] });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    setRail((r) => ({ status: 'loading', items: r.items }));
    fetch(url, { cache: 'no-store', signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d: { items?: BrowseItem[] } = await r.json();
        setRail({ status: 'ready', items: d.items ?? [] });
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setRail({ status: 'error', items: [] });
      });
    return () => ctrl.abort();
  }, [url, n]);
  return { ...rail, retry: useCallback(() => setN((x) => x + 1), []) };
}

/** True once `active` has lasted 300ms: skeletons never flash on fast loads (CREATIVE-DIRECTION §3). */
export function useLate(active: boolean) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return setLate(false);
    const id = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(id);
  }, [active]);
  return late;
}

export function RailSkeleton() {
  return (
    <div className="rq-posters rq-posters--row rq2-rail" aria-hidden="true">
      {Array.from({ length: 14 }).map((_, i) => (
        <div key={i} className="rq2-rail-item">
          <div className="rq2-skel aspect-2/3" />
          <div className="rq2-skel mt-2 h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function InlineError({ onRetry }: { onRetry: () => void }) {
  const { t } = useLang();
  return (
    <div className="rq2-home-error" role="alert">
      <p className="rq2-small text-white">{t('hub.home2.error')}</p>
      <button type="button" className="rq2-textbtn rq2-textbtn--edge" onClick={onRetry}>
        {t('hub.browse2.retry')}
      </button>
    </div>
  );
}

export function HomeView() {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  const mine = useMyRequests();
  const signedIn = viewer?.status === 'in';
  const viewerKnown = !!viewer && viewer.status !== 'loading';

  // ---- who, and the greeting (client clock, after mount) -------------------------------------
  const [localName, setLocalName] = useState<string | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [showMoved, setShowMoved] = useState(false);
  useEffect(() => {
    try {
      const n = JSON.parse(localStorage.getItem('surflix_guest_info') || '{}').name;
      if (typeof n === 'string' && n.trim()) setLocalName(n.trim());
    } catch {}
    setHour(new Date().getHours());
    const start = NAV_SWITCH_DATE ? Date.parse(NAV_SWITCH_DATE) : NaN;
    const inWindow = Number.isNaN(start) || Date.now() < start + MOVED_DAYS * DAY;
    let hidden = false;
    try {
      hidden = localStorage.getItem(MOVED_KEY) === '1';
    } catch {}
    setShowMoved(inWindow && !hidden);
  }, []);
  const name = (signedIn ? viewer?.name : localName)?.split(' ')[0] || null;
  const greeting =
    name && hour !== null
      ? t(hour < 12 ? 'hub.home2.greet.morning' : hour < 18 ? 'hub.home2.greet.afternoon' : 'hub.home2.greet.evening', { name })
      : null;

  // ---- follows (signed in only) --------------------------------------------------------------
  const [follows, setFollows] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; items: FollowItem[] }>({ status: 'idle', items: [] });
  useEffect(() => {
    if (!signedIn) {
      setFollows({ status: 'ready', items: [] });
      return;
    }
    setFollows({ status: 'loading', items: [] });
    fetch('/api/follow', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d: { items?: FollowItem[] } = await r.json();
        setFollows({ status: 'ready', items: d.items ?? [] });
      })
      // a follow list that fails only means no follow can be featured; requests still decide
      .catch(() => setFollows({ status: 'error', items: [] }));
  }, [signedIn]);

  // ---- Ready for you ---------------------------------------------------------------------------
  const feature = useMemo<Feature | null>(() => {
    const since = Date.now() - READY_DAYS * DAY;
    const list: Feature[] = [];
    for (const r of mine.requests) {
      const at = r.availableAt ? Date.parse(r.availableAt) : NaN;
      if (r.status !== 'AVAILABLE' || !r.tmdbId || Number.isNaN(at) || at < since) continue;
      list.push({
        tmdbId: r.tmdbId,
        mediaType: r.mediaType,
        title: r.title,
        year: getYear(r.releaseDate ?? undefined),
        posterPath: r.posterPath ?? null,
        backdropPath: r.backdropPath ?? null,
        jellyfinId: r.jellyfinId ?? null,
        at,
        why: 'mine',
        requestId: r.id,
      });
    }
    for (const f of follows.items) {
      const at = f.notifiedAt ? Date.parse(f.notifiedAt) : NaN;
      if (f.state !== 'ready' || Number.isNaN(at) || at < since) continue;
      if (list.some((x) => x.tmdbId === f.tmdbId && x.mediaType === f.mediaType)) continue;
      list.push({ tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title, year: '', posterPath: f.posterPath, backdropPath: null, jellyfinId: f.jellyfinId ?? null, at, why: 'followed' });
    }
    list.sort((a, b) => b.at - a.at);
    return list[0] ?? null;
  }, [mine.requests, follows.items]);

  // a follow (or an old request row) has no backdrop or year: ask /api/detail once for that title
  const [extra, setExtra] = useState<{ key: string; backdropPath: string | null; year: string } | null>(null);
  const featureKey = feature ? `${feature.mediaType}:${feature.tmdbId}` : '';
  const needsDetail = !!feature && (!feature.backdropPath || !feature.year);
  useEffect(() => {
    if (!feature || !needsDetail || extra?.key === featureKey) return;
    let live = true;
    fetch(`/api/detail?type=${feature.mediaType}&id=${feature.tmdbId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setExtra({ key: featureKey, backdropPath: d?.backdropPath ?? null, year: getYear(d?.releaseDate) }))
      .catch(() => live && setExtra({ key: featureKey, backdropPath: null, year: '' }));
    return () => {
      live = false;
    };
  }, [featureKey, needsDetail]); // eslint-disable-line react-hooks/exhaustive-deps
  const fx = extra?.key === featureKey ? extra : null;

  // ---- Your requests ---------------------------------------------------------------------------
  const yours = mine.requests.filter((r) => IN_FLIGHT_STATUSES.has(r.status) && r.id !== feature?.requestId);
  const mineLoading = mine.state === 'idle' || mine.state === 'loading';
  // wait for follows too before drawing the top, so a featured follow doesn't pop in above the rails
  const topLoading = mineLoading || (signedIn && follows.status === 'loading') || !viewerKnown;
  const topLate = useLate(topLoading);

  // ---- rails -------------------------------------------------------------------------------------
  const fresh = useRail('/api/browse?scope=on&sort=new&limit=14');
  const brandNew = mine.state === 'ready' && mine.requests.length === 0;
  const showTrending = viewerKnown && (!signedIn || brandNew);
  const trending = useRail(showTrending ? '/api/browse?scope=missing&sort=trending&limit=14' : null);
  const freshLate = useLate(fresh.status === 'loading');
  const trendingLate = useLate(trending.status === 'loading');

  // ---- modals ------------------------------------------------------------------------------------
  const [selected, setSelected] = useState<JellyseerrMediaItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  function openItem(item: JellyseerrMediaItem) {
    setSelected(item);
    setDetailOpen(true);
  }

  async function openFromLink(type: 'movie' | 'tv', id: number) {
    try {
      const res = await fetch(`/api/detail?type=${type}&id=${id}`);
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json();
      openItem({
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
      } as JellyseerrMediaItem);
    } catch {
      setToast({ message: t('hub.open.error'), variant: 'error' });
    }
  }

  // ---- render helpers ----------------------------------------------------------------------------
  const base = config?.jellyfinUrl ?? '';
  const typeWord = (mt: string) => (mt === 'tv' ? t('hub.poster.series') : t('hub.poster.movie'));
  const poster = (it: BrowseItem) => {
    const own = mine.inFlight(it.mediaType, it.tmdbId);
    return (
      <div key={`${it.mediaType}:${it.tmdbId}`} className="rq2-rail-item">
        <PosterCard
          variant="v2"
          item={toMediaItem(it)}
          posterSrc={it.jellyfinId ? (config ? (base ? posterUrl(it.jellyfinId, base, 342) : null) : null) : undefined}
          marker={own ? 'progress' : 'none'}
          progress={own ? progressOf(own.status) : undefined}
          markerLabel={own ? t('hub.poster.yours', { status: t(`hub.status.${own.status}`) }) : undefined}
          requestHint={!it.onSurflix && !own}
          onClick={() => openItem(toMediaItem(it))}
        />
      </div>
    );
  };

  function railBody(rail: Rail & { retry: () => void }, late: boolean, empty: string | null) {
    if (rail.status === 'loading') return late ? <RailSkeleton /> : <div className="rq2-rail-hold" />;
    if (rail.status === 'error') return <InlineError onRetry={rail.retry} />;
    if (!rail.items.length) return empty ? <p className="rq2-small text-rq-muted">{empty}</p> : null;
    return <div className="rq-posters rq-posters--row rq2-rail">{rail.items.map(poster)}</div>;
  }

  // the greeting goes on whichever section comes first
  const sections: Array<{ key: string; render: (greet: string | null) => React.ReactNode }> = [];

  if (topLoading) {
    if (topLate) {
      sections.push({
        key: 'wait',
        render: () => <div className="rq2-skel rq2-feature-skel" aria-hidden="true" />,
      });
    }
  } else {
    if (feature) {
      const year = feature.year || fx?.year || '';
      const watchHref = watchHrefFor(feature.jellyfinId, config);
      sections.push({
        key: 'ready',
        render: (greet) => (
          <section aria-labelledby="rq2-h-ready">
            <SectionHeader id="rq2-h-ready" title={t('hub.home2.ready')} greeting={greet} />
            <FeatureCard
              title={feature.title}
              meta={[year, typeWord(feature.mediaType)].filter(Boolean).join(' · ')}
              line={feature.why === 'mine' ? t('hub.follow.mine') : t('hub.home2.readyFollowed')}
              backdropPath={feature.backdropPath ?? fx?.backdropPath ?? null}
              posterPath={feature.posterPath}
              watchHref={watchHref}
              watchLabel={t('nav.watch')}
              watchAria={t('hub.home2.watchTitle', { title: feature.title })}
              onDetails={() =>
                openItem(
                  toMediaItem({
                    tmdbId: feature.tmdbId,
                    mediaType: feature.mediaType,
                    title: feature.title,
                    year: year ? Number(year) : null,
                    posterPath: feature.posterPath,
                    jellyfinId: feature.jellyfinId,
                    onSurflix: true,
                    partly: false,
                  })
                )
              }
            />
          </section>
        ),
      });
    }
    if (mine.state === 'error') {
      sections.push({
        key: 'yours-error',
        render: (greet) => (
          <section aria-labelledby="rq2-h-yours">
            <SectionHeader id="rq2-h-yours" title={t('hub.home2.yours')} greeting={greet} />
            <InlineError onRetry={() => mine.refresh()} />
          </section>
        ),
      });
    } else if (yours.length > 0) {
      sections.push({
        key: 'yours',
        render: (greet) => (
          <section aria-labelledby="rq2-h-yours">
            <SectionHeader
              id="rq2-h-yours"
              title={t('hub.home2.yours')}
              greeting={greet}
              seeAll={{ href: '/me/requests', label: t('hub.sec.seeAll') }}
            />
            <div className="rq2-rstrip">
              {yours.map((r: MyRequest) => (
                <RequestCard key={r.id} request={r} watchHref={watchHrefFor(r.jellyfinId, config)} />
              ))}
            </div>
          </section>
        ),
      });
    }
  }

  sections.push({
    key: 'new',
    render: (greet) => (
      <section aria-labelledby="rq2-h-new">
        <SectionHeader
          id="rq2-h-new"
          title={t('hub.home2.new')}
          greeting={greet}
          seeAll={{ href: '/browse?scope=on&sort=new', label: t('hub.sec.seeAll') }}
        />
        {railBody(fresh, freshLate, t('hub.home2.newEmpty'))}
      </section>
    ),
  });

  if (showTrending && !(trending.status === 'ready' && trending.items.length === 0)) {
    sections.push({
      key: 'trending',
      render: (greet) => (
        <section aria-labelledby="rq2-h-trending">
          <SectionHeader
            id="rq2-h-trending"
            title={t('hub.home2.trendingMissing')}
            greeting={greet}
            seeAll={{ href: '/browse?scope=missing&sort=trending', label: t('hub.sec.seeAll') }}
          />
          {railBody(trending, trendingLate, null)}
        </section>
      ),
    });
  }

  return (
    <div className="rq-wrap rq2-home pb-16 pt-6 md:pt-10">
      <h1 className="sr-only">{t('pb.nav.home')}</h1>

      {showMoved && (
        <div className="rq2-moved">
          <p className="rq2-small">{t('hub.home2.moved')}</p>
          <button
            type="button"
            className="rq2-moved-x"
            aria-label={t('hub.home2.movedHide')}
            onClick={() => {
              setShowMoved(false);
              try {
                localStorage.setItem(MOVED_KEY, '1');
              } catch {}
            }}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      {viewer?.status === 'out' && (
        <div className="rq2-home-door rq2-small text-rq-muted">
          {/* two pairs that wrap as wholes: the question always stays next to its button */}
          <span className="rq2-home-door-pair">
            {t('hub.home2.haveAccount')}
            <button type="button" className="rq2-textbtn" onClick={() => viewer.openLogin()}>
              {t('hub.nav.signIn')}
            </button>
          </span>
          <span className="rq2-home-door-pair">
            {t('hub.noAccount')}
            <GetAccessButton className="rq2-textbtn" />
          </span>
        </div>
      )}

      <div className="rq2-home-body">
        {sections.map((s, i) => (
          <div key={s.key}>{s.render(i === 0 ? greeting : null)}</div>
        ))}
      </div>

      <Suspense fallback={null}>
        <OpenParam onOpen={openFromLink} />
      </Suspense>
      <DetailModal
        item={selected}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        onRequest={(item) => {
          setSelected(item);
          setDetailOpen(false);
          setRequestOpen(true);
        }}
        onRequestImprovement={(item) => {
          setSelected(item);
          setDetailOpen(false);
          setRemarkOpen(true);
        }}
      />
      <RequestFormModal item={selected} open={requestOpen} onClose={() => setRequestOpen(false)} successMode="inline" onSuccess={() => mine.refresh()} />
      <RemarkFormModal
        item={selected}
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        onSuccess={() => {
          setRemarkOpen(false);
          setToast({ message: t('hub.toast.noteSent'), variant: 'success' });
        }}
      />
      <Toast message={toast?.message || ''} variant={toast?.variant} open={!!toast} onClose={() => setToast(null)} />
    </div>
  );
}

/** Reads ?open=<movie|tv>:<id> once per value, hands it to the page, then drops it from the URL. */
export function OpenParam({ onOpen }: { onOpen: (type: 'movie' | 'tv', id: number) => void }) {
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
