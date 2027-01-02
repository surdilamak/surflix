/**
 * Browse v2 (IA stage 2, S2-03/S2-04/S2-05): the one catalogue.
 *
 * Title + count line, a search field, the scope switch (sticky under the bar on phones), the Catalog
 * toolbar (catalog-toolbar.tsx: Type · Genre · Year · Sort, active chips, the phone Filters sheet), the poster grid with at most one marker per
 * poster, and load more. The URL is the state: `scope`, `q`, `type`, `genre`, `yearFrom`, `yearTo`, `sort`;
 * changing scope keeps the query and filters. Old links: `year=YYYY` reads as from = to = YYYY, and
 * `sort=new` reads as `added` in On Surflix (what it meant there) and `released` elsewhere.
 * Default order: On Surflix = newest release first (`released`), the other scopes = trending.
 *
 * Markers (CREATIVE-DIRECTION §3, review Q3): your own request in flight = the accent bar, in every scope
 * (a partly ready series you asked for included); Ready = the green disc, in Everything only.
 * Not on Surflix = no marker; the "Request" hint shows on hover/focus only.
 *
 * Empty: On Surflix + query → one line and the "Found outside the library" row (`outside`); the outside
 * lookup failed → Search everything; nothing anywhere → noneQuery + Clear search; filters with no result
 * → emptyScope + Try {next scope}. Loading: one skeleton for the grid after 300ms. Error: inline + Retry.
 * Every poster opens the existing DetailModal on a plain click. Each poster is also a real
 * link to `/title/{type}/{id}` (middle-click, ⌘-click, long-press, no-JS reach the page).
 *
 * Watch later: signed in, every poster that is on Surflix carries a bookmark toggle (top-right, its own
 * button after the card link). State comes from the viewer provider, so it matches the title page and /me.
 *
 * API: GET /api/browse (.planning/api/API-CONTRACT.md, IA stage 2); POST /api/viewer/later via the provider.
 */
'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';
import { posterUrl } from '@/lib/jellyfin';
import { GENRES_EN, GENRES_ID } from '@/lib/i18n-hub';
import { useLang } from '@/components/connections/lang-provider';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useMyRequests, progressOf } from '@/lib/hooks/use-my-requests';
import { ScopeSwitch, type BrowseScope } from '@/components/ui/scope-switch';
import { CatalogToolbar, orderedYears } from './catalog-toolbar';
import { PageHeader } from './page-header';
import { PosterCard } from '@/components/ui/poster-card';
import { EmptyState } from '@/components/ui/empty-state';
import { DetailModal } from '@/components/ui/detail-modal';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { WatchLaterToggle } from '@/components/connections/watch-later-button';
import { OpenParamV3, fetchTitleItem } from './open-param';
import { RequestFormModal } from '@/components/ui/request-form-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { Toast } from '@/components/ui/toast';

type Sort = 'released' | 'added' | 'trending' | 'soon';
type MediaType = 'movie' | 'tv';

export interface BrowseItem {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  jellyfinId: string | null;
  onSurflix: boolean;
  partly: boolean;
}

interface BrowseResponse {
  scope: BrowseScope;
  items: BrowseItem[];
  page: number;
  hasMore: boolean;
  total: number | null;
  outside: null | { items: BrowseItem[]; error?: boolean };
}

const SCOPES: BrowseScope[] = ['on', 'missing', 'all'];
const defaultSort = (scope: BrowseScope): Sort => (scope === 'on' ? 'released' : 'trending');
const SORTS_BY_SCOPE: Record<BrowseScope, Sort[]> = {
  on: ['released', 'added', 'trending'],
  missing: ['trending', 'released', 'soon'],
  all: ['trending', 'released', 'soon'],
};

/** A sort the scope does not offer becomes the nearest one it does (soon in On Surflix, added elsewhere). */
function fitSort(scope: BrowseScope, sort: Sort): Sort {
  return SORTS_BY_SCOPE[scope].includes(sort) ? sort : 'released';
}
const YEAR = /^\d{4}$/;

/** DetailModal still takes a Jellyseerr item (plan §2.5): build one from a Browse item. */
export function toMediaItem(it: BrowseItem): JellyseerrMediaItem {
  const date = it.year ? `${it.year}-01-01` : undefined;
  return {
    id: it.tmdbId,
    mediaType: it.mediaType,
    title: it.mediaType === 'movie' ? it.title : undefined,
    name: it.mediaType === 'tv' ? it.title : undefined,
    posterPath: it.posterPath ?? undefined,
    releaseDate: it.mediaType === 'movie' ? date : undefined,
    firstAirDate: it.mediaType === 'tv' ? date : undefined,
    // 5 = Available, 4 = Partly available (Jellyseerr media status)
    mediaInfo: it.onSurflix ? { id: 0, tmdbId: it.tmdbId, status: it.partly ? 4 : 5 } : undefined,
  } as JellyseerrMediaItem;
}

/** Read the Browse state from the URL, with defaults and validation (bad values fall back quietly). */
function readState(sp: URLSearchParams) {
  const scope = (SCOPES as string[]).includes(sp.get('scope') ?? '') ? (sp.get('scope') as BrowseScope) : 'on';
  const typeRaw = sp.get('type');
  const type: MediaType | '' = typeRaw === 'movie' || typeRaw === 'tv' ? typeRaw : '';
  const genre = /^\d{1,6}$/.test(sp.get('genre') ?? '') ? (sp.get('genre') as string) : '';
  const y = (k: string) => (YEAR.test(sp.get(k) ?? '') ? (sp.get(k) as string) : '');
  const old = y('year'); // old single-year links
  let yearFrom = y('yearFrom');
  let yearTo = y('yearTo');
  if (!yearFrom && !yearTo && old) yearFrom = yearTo = old;
  ({ yearFrom, yearTo } = orderedYears(yearFrom, yearTo));
  const sortRaw = sp.get('sort');
  const sortIn: Sort | null =
    sortRaw === 'new'
      ? scope === 'on' ? 'added' : 'released'
      : sortRaw === 'released' || sortRaw === 'added' || sortRaw === 'trending' || sortRaw === 'soon'
        ? sortRaw
        : null;
  const sort = fitSort(scope, sortIn ?? defaultSort(scope)); // API 400 badSort otherwise
  const q = (sp.get('q') ?? '').trim().slice(0, 100);
  return { scope, type, genre, yearFrom, yearTo, sort, q };
}
type BrowseState = ReturnType<typeof readState>;

function apiQuery(s: BrowseState, page: number, limit?: number) {
  const p = new URLSearchParams({ scope: s.scope, sort: s.sort, page: String(page) });
  if (s.q.length >= 2) p.set('q', s.q);
  if (s.type) p.set('type', s.type);
  if (s.genre) p.set('genre', s.genre);
  if (s.yearFrom) p.set('yearFrom', s.yearFrom);
  if (s.yearTo) p.set('yearTo', s.yearTo);
  if (limit) p.set('limit', String(limit));
  return `/api/browse?${p.toString()}`;
}

/** Show a region's skeleton only after 300ms, so fast loads don't flash (CREATIVE-DIRECTION §3). */
function useLate(active: boolean, ms = 300) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) {
      setLate(false);
      return;
    }
    const id = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(id);
  }, [active, ms]);
  return late;
}

function GridSkeleton({ count = 14 }: { count?: number }) {
  return (
    <div className="rq-posters" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <div className="rq2-skel aspect-2/3" />
          <div className="rq2-skel mt-2 h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function BrowseView() {
  return (
    <Suspense fallback={<div className="rq-wrap py-6 md:py-10"><GridSkeleton /></div>}>
      <BrowseInner />
    </Suspense>
  );
}

function BrowseInner() {
  const { t, lang } = useLang();
  const router = useRouter();
  const sp = useSearchParams();
  // this page is the Catalog at /catalog (middleware rewrite of /browse)
  const viewer = useViewerOptional();
  const here = '/catalog';
  const config = useAppConfig();
  const mine = useMyRequests();
  const state = useMemo(() => readState(new URLSearchParams(sp.toString())), [sp]);
  const key = apiQuery(state, 1);

  const [items, setItems] = useState<BrowseItem[]>([]);
  const [resp, setResp] = useState<BrowseResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [moreState, setMoreState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [stats, setStats] = useState<{ moviesCount: number; seriesCount: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const [field, setField] = useState(state.q);

  const [selected, setSelected] = useState<JellyseerrMediaItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error'; action?: { label: string; href: string } } | null>(null);

  // ---- URL is the state ----------------------------------------------------------------------
  const go = useCallback(
    (patch: Partial<BrowseState>) => {
      const next = { ...state, ...patch };
      next.sort = fitSort(next.scope, next.sort);
      Object.assign(next, orderedYears(next.yearFrom, next.yearTo));
      const p = new URLSearchParams();
      if (next.scope !== 'on') p.set('scope', next.scope);
      if (next.q) p.set('q', next.q);
      if (next.type) p.set('type', next.type);
      if (next.genre) p.set('genre', next.genre);
      if (next.yearFrom) p.set('yearFrom', next.yearFrom);
      if (next.yearTo) p.set('yearTo', next.yearTo);
      if (next.sort !== defaultSort(next.scope)) p.set('sort', next.sort);
      const qs = p.toString();
      router.replace(`${here}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [state, router, here]
  );

  // the field follows the URL (bar search, back/forward); typing updates the URL after 400ms. A URL change that came
  // from typing does not write back into the field: editing "ab" down to "a" clears q, and the field must keep its
  // "a" (and stay mounted with its hint) instead of being emptied (code review F2)
  const typedQ = useRef<string | null>(null);
  useEffect(() => {
    if (typedQ.current === state.q) {
      typedQ.current = null;
      return;
    }
    typedQ.current = null;
    setField(state.q);
  }, [state.q]);
  useEffect(() => {
    const v = field.trim();
    if (v === state.q || (v.length === 1 && !state.q)) return;
    const id = setTimeout(() => {
      const next = v.length >= 2 ? v : '';
      typedQ.current = next;
      go({ q: next });
    }, 400);
    return () => clearTimeout(id);
  }, [field]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- data ----------------------------------------------------------------------------------
  useEffect(() => {
    const ctrl = new AbortController();
    setStatus('loading');
    setMoreState('idle');
    fetch(key, { cache: 'no-store', signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d: BrowseResponse = await r.json();
        setResp(d);
        setItems(d.items);
        setStatus('ready');
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setStatus('error');
      });
    return () => ctrl.abort();
  }, [key, retry]);

  // nothing anywhere for a query: one row of titles to request instead, full width under the empty
  // state, so the page has no dead right half at 1440 (QA m12). Fetched once, on first need.
  const [suggest, setSuggest] = useState<BrowseItem[] | null>(null);
  const nothingAnywhere =
    status === 'ready' &&
    items.length === 0 &&
    state.q.length >= 2 &&
    !(state.scope === 'on' && resp?.outside && (resp.outside.items.length > 0 || resp.outside.error));
  useEffect(() => {
    if (!nothingAnywhere || suggest) return;
    fetch('/api/browse?scope=missing&sort=trending&limit=12', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: BrowseResponse | null) => setSuggest(d?.items ?? []))
      .catch(() => setSuggest([]));
  }, [nothingAnywhere, suggest]);

  useEffect(() => {
    fetch('/api/library-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setStats({ moviesCount: d.moviesCount, seriesCount: d.seriesCount }))
      .catch(() => {});
  }, []);

  async function loadMore() {
    if (!resp) return;
    setMoreState('loading');
    try {
      const r = await fetch(apiQuery(state, resp.page + 1), { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const d: BrowseResponse = await r.json();
      setResp(d);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => `${p.mediaType}:${p.tmdbId}`));
        return [...prev, ...d.items.filter((x) => !seen.has(`${x.mediaType}:${x.tmdbId}`))];
      });
      setMoreState('idle');
    } catch {
      setMoreState('error');
    }
  }

  const late = useLate(status === 'loading');

  // ---- posters -------------------------------------------------------------------------------
  const base = config?.jellyfinUrl ?? '';
  const posterSrcOf = (it: BrowseItem) =>
    it.jellyfinId ? (config ? (base ? posterUrl(it.jellyfinId, base, 342) : null) : null) : undefined;

  function open(it: BrowseItem) {
    setSelected(toMediaItem(it));
    setDetailOpen(true);
  }

  const poster = (it: BrowseItem, scope: BrowseScope) => {
    const own = mine.inFlight(it.mediaType, it.tmdbId);
    const marker = own ? 'progress' : scope === 'all' && it.onSurflix ? 'ready' : 'none';
    return (
      <PosterCard
        key={`${it.mediaType}:${it.tmdbId}`}
        variant="v2"
        item={toMediaItem(it)}
        posterSrc={posterSrcOf(it)}
        marker={marker}
        progress={own ? progressOf(own.status) : undefined}
        markerLabel={own ? t('hub.poster.yours', { status: t(`hub.status.${own.status}`) }) : undefined}
        requestHint={!it.onSurflix && !own}
        // the title page is one-domain only (TITLE-PAGE-PLAN §1.3); a plain click keeps the quick-look
        href={`/title/${it.mediaType}/${it.tmdbId}`}
        onClick={() => open(it)}
        // Watch later only for titles on Surflix; the toggle itself renders nothing signed out
        action={
          it.onSurflix && viewer?.status === 'in' ? (
            <WatchLaterToggle
              mediaType={it.mediaType}
              tmdbId={it.tmdbId}
              title={it.title}
              onError={() => setToast({ message: t(typeof navigator !== 'undefined' && navigator.onLine === false ? 'hub.title.offline' : 'later.err'), variant: 'error' })}
            />
          ) : undefined
        }
      />
    );
  };

  // ---- filters -------------------------------------------------------------------------------
  const genres = lang === 'id' ? GENRES_ID : GENRES_EN;
  const genreOptions = [
    { value: '', label: t('hub.browse2.filter.anyGenre') },
    ...Object.entries(genres)
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, lang)),
  ];
  // From / To offer next year back to 1900, newest first (the old single-year list stopped at 1950)
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear + 2 - 1900 }, (_, i) => String(thisYear + 1 - i));
  const sortOptions = SORTS_BY_SCOPE[state.scope].map((s) => ({ value: s, label: t(`hub.browse2.sort.${s}`) }));
  const filtered = !!(state.type || state.genre || state.yearFrom || state.yearTo);

  const scopeName = (s: BrowseScope) => t(`hub.browse2.scope.${s}`);
  const nextScope: BrowseScope | null = state.scope === 'all' ? null : 'all';

  // ---- render --------------------------------------------------------------------------------
  const fmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US');
  const hasQuery = state.q.length >= 2;
  const outside = resp?.outside ?? null;
  const showMore = status === 'ready' && resp?.hasMore && !(state.scope === 'on' && state.sort === 'trending');
  const remaining = resp?.total != null ? Math.max(0, resp.total - items.length) : null;
  const countLine =
    stats && (stats.moviesCount > 0 || stats.seriesCount > 0)
      ? t('hub.browse2.count', { films: fmt.format(stats.moviesCount), series: fmt.format(stats.seriesCount) })
      : null;
  const emptyResult = status === 'ready' && items.length === 0;

  return (
    <div className="rq-wrap rq2-browse rq3c">
      {/* the shared page head (SITEWIDE-DIRECTION §6.1); the count row is always kept, as below */}
      <PageHeader
        title={t('hub.browse3.title')}
        meta={<span aria-hidden={!countLine || emptyResult ? true : undefined}>{!countLine || emptyResult ? '\u00a0' : countLine}</span>}
      />

      {/* IA v3: search lives in the bar (131:59); the page field only shows while a query is active, to clear it */}
      {/* shown while a query is active, and while the visitor is still typing in it (a one-letter field clears q) */}
      {(state.q || field) && (
      <form role="search" className="rq2-browse-search" onSubmit={(e) => { e.preventDefault(); go({ q: field.trim().length >= 2 ? field.trim() : '' }); }}>
        <label htmlFor="rq2-browse-q" className="sr-only">{t('hub.browse3.search.label')}</label>
        <Search className="rq2-browse-search-glyph" aria-hidden="true" />
        <input
          id="rq2-browse-q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={100}
          placeholder={t('pb.search.placeholder')}
          aria-describedby="rq2-browse-q-min"
          value={field}
          onChange={(e) => setField(e.target.value)}
        />
        {field && (
          <button type="button" className="rq2-browse-search-x" aria-label={t('hub.browse2.clear')} onClick={() => { setField(''); go({ q: '' }); }}>
            <X aria-hidden="true" />
          </button>
        )}
      </form>
      )}
      {/* one letter is not searched (UX-22 / audit 2027-01 m1): say so instead of showing the whole catalog silently.
          Always mounted, only its text changes, so screen readers announce it (code review F2). */}
      <p id="rq2-browse-q-min" className="rq2-browse-min" role="status">
        {field.trim().length === 1 ? t('hub.search.min') : ''}
      </p>

      {/* scope + toolbar share one row from 1024 (SITEWIDE-DIRECTION §6.1) */}
      <div className="rq3c-bar">
      <ScopeSwitch sticky value={state.scope} onChange={(scope) => go({ scope, sort: state.sort === defaultSort(state.scope) ? defaultSort(scope) : state.sort })} className="mt-2 md:mt-4" />

      <div className="rq3-toolbar-wrap">
        <CatalogToolbar
          filters={{ type: state.type, genre: state.genre, yearFrom: state.yearFrom, yearTo: state.yearTo }}
          onFilters={(patch) => go(patch)}
          genreOptions={genreOptions}
          years={years}
          genreName={(id) => genres[id] ?? t('hub.browse2.filter.genre')}
          sort={state.sort}
          sortOptions={sortOptions}
          onSort={(sort) => go({ sort })}
          countUrl={(f) => (state.scope === 'on' ? apiQuery({ ...state, ...f }, 1, 1) : null)}
        />
      </div>
      </div>

      {state.scope === 'on' && state.sort === 'trending' && (
        <p className="rq2-small mt-3 text-rq-muted">{t('hub.browse2.trendingNote')}</p>
      )}

      <section className="mt-6" aria-live="polite" aria-busy={status === 'loading'}>
        {status === 'loading' && (late ? <GridSkeleton /> : <div className="min-h-[50svh]" />)}

        {status === 'error' && (
          <div className="rq2-inline-error" role="alert">
            <p className="rq2-empty-sentence">{t('hub.browse2.errorTitle')}</p>
            <button type="button" className="rq-btn rq-btn-secondary mt-4" onClick={() => setRetry((n) => n + 1)}>
              {t('hub.browse2.retry')}
            </button>
          </div>
        )}

        {status === 'ready' && items.length > 0 && <div className="rq-posters">{items.map((it) => poster(it, state.scope))}</div>}

        {/* On Surflix + query + nothing: one line, then the outside row (review Q2) */}
        {status === 'ready' && items.length === 0 && hasQuery && state.scope === 'on' && outside && (outside.items.length > 0 || outside.error) && (
          <div>
            <h2 className="rq2-heading rq3-none-h">{t('pb.search.empty.title', { q: state.q })}</h2>
            <button type="button" className="rq-btn rq-btn-secondary mt-4" onClick={() => go({ scope: 'all' })}>
              {t('pb.search.empty.action')}
            </button>
            {outside.items.length > 0 && (
              <div className="mt-10">
                <h2 className="rq2-heading">{t('hub.ql.missing.title')}</h2>
                {viewer?.status === 'out' && <p className="rq2-small mt-2 text-rq-muted">{t('pb.search.empty.hint.out')}</p>}
                <div className="rq-posters mt-4">{outside.items.map((it) => poster(it, 'missing'))}</div>
              </div>
            )}
          </div>
        )}

        {/* nothing anywhere for the query */}
        {status === 'ready' &&
          items.length === 0 &&
          hasQuery &&
          !(state.scope === 'on' && outside && (outside.items.length > 0 || outside.error)) && (
            <EmptyState
              variant="v2"
              live
              sentence={t('hub.browse.noneQuery', { q: state.q })}
              action={{ label: t('hub.browse2.clear'), onClick: () => { setField(''); go({ q: '' }); } }}
            />
          )}
        {nothingAnywhere && suggest && suggest.length > 0 && (
          <div className="mt-6">
            <h2 className="rq2-heading">{t('hub.home2.trendingMissing')}</h2>
            <div className="rq-posters rq-posters--row mt-4">{suggest.map((it) => poster(it, 'missing'))}</div>
          </div>
        )}

        {/* filters or scope with nothing in it */}
        {status === 'ready' && items.length === 0 && !hasQuery && (
          <EmptyState
            variant="v2"
            live
            sentence={t('hub.browse2.emptyScope')}
            action={
              nextScope
                ? { label: t('hub.browse2.tryScope', { scope: scopeName(nextScope) }), onClick: () => go({ scope: nextScope }) }
                : filtered
                  ? { label: t('hub.browse2.filter.clear'), onClick: () => go({ type: '', genre: '', yearFrom: '', yearTo: '' }) }
                  : undefined
            }
          />
        )}

        {showMore && (
          <div className="rq3c-more">
            <button type="button" className="btn btn--secondary btn--lg" onClick={loadMore} disabled={moreState === 'loading'} aria-busy={moreState === 'loading'}>
              {remaining != null
                ? t('hub.browse2.moreOf', { n: fmt.format(Math.min(60, remaining)), total: fmt.format(resp?.total ?? 0) })
                : t('hub.browse2.more')}
            </button>
            {moreState === 'error' && (
              <p className="rq2-small rq2-problem-text mt-2" role="alert">{t('hub.browse2.errorTitle')}</p>
            )}
          </div>
        )}
      </section>

      <Suspense fallback={null}>
        <OpenParamV3
          signedIn={viewer?.status === 'in'}
          known={!!viewer && viewer.status !== 'loading'}
          onOpen={async (type, id, request) => {
            const got = await fetchTitleItem(type, id);
            if (!got) return setToast({ message: t('hub.open.error'), variant: 'error' });
            setSelected(got.item);
            if (request && !got.houseRuleBlocked) setRequestOpen(true);
            else setDetailOpen(true);
          }}
        />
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
      <RequestFormModal
        item={selected}
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        successMode="inline"
        onSuccess={() => mine.refresh()}
      />
      <RemarkFormModal
        item={selected}
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        onSuccess={() => {
          setRemarkOpen(false);
          setToast({ message: t('hub.toast.noteSent'), variant: 'success' });
        }}
      />
      <Toast message={toast?.message || ''} variant={toast?.variant} action={toast?.action} open={!!toast} onClose={() => setToast(null)} />
    </div>
  );
}
