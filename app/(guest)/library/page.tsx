/**
 * Library Page (/library)
 *
 * The real Surflix library: every title in the LibraryTitle snapshot (synced from Jellyfin), newest
 * first. Same data as Reference "Just added" (GET /api/library -> recentTitles).
 *
 * States: loading (skeleton) · ready (grid + load more) · indexing (titles exist but have no date yet,
 * a background sync is filling them in) · empty (the snapshot really has no titles) · error (retry).
 * The empty state is only used when the API says total = 0, so it never claims an empty library by mistake.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { posterUrl } from '@/lib/jellyfin';
import { DetailModal } from '@/components/ui/detail-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { Toast } from '@/components/ui/toast';
import { PosterGridSkeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Icons } from '@/components/ui/icons';
import { useLang } from '@/components/connections/lang-provider';
import { JellyseerrMediaItem } from '@/lib/jellyseerr';

interface LibraryRow {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  jellyfinId: string;
  addedAt: string;
}

type Mode = 'loading' | 'ready' | 'indexing' | 'empty' | 'error';

const PAGE = 60;

export default function LibraryPage() {
  const { t, lang } = useLang();
  const config = useAppConfig();
  const [mode, setMode] = useState<Mode>('loading');
  const [rows, setRows] = useState<LibraryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedItem, setSelectedItem] = useState<JellyseerrMediaItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const load = useCallback(async (n: number, more: boolean) => {
    if (more) setLoadingMore(true);
    else setMode('loading');
    try {
      const res = await fetch(`/api/library?limit=${n}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data: { titles: LibraryRow[]; total: number; pendingBackfill: boolean } = await res.json();
      setRows(data.titles ?? []);
      setTotal(data.total ?? 0);
      setLimit(n);
      if ((data.titles ?? []).length > 0) setMode('ready');
      else if ((data.total ?? 0) > 0) setMode('indexing');
      else setMode('empty');
    } catch {
      // a failed "load more" keeps what is already on screen
      if (!more) setMode('error');
      else setToast({ message: t('hub.library.errorTitle'), variant: 'error' });
    } finally {
      setLoadingMore(false);
    }
  }, [t]);

  useEffect(() => {
    load(PAGE, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // The detail modal fetches overview, backdrop and credits itself; the snapshot only knows the title.
  function toMediaItem(row: LibraryRow): JellyseerrMediaItem {
    const date = row.year ? `${row.year}-01-01` : undefined;
    return {
      id: row.tmdbId,
      mediaType: row.mediaType,
      title: row.mediaType === 'movie' ? row.title : undefined,
      name: row.mediaType === 'tv' ? row.title : undefined,
      releaseDate: row.mediaType === 'movie' ? date : undefined,
      firstAirDate: row.mediaType === 'tv' ? date : undefined,
      mediaInfo: { id: 0, tmdbId: row.tmdbId, status: 5 }, // 5 = Available
    } as JellyseerrMediaItem;
  }

  function openDetail(row: LibraryRow) {
    setSelectedItem(toMediaItem(row));
    setDetailOpen(true);
  }

  const numberFmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US');

  return (
    <div className="rq-wrap py-6 md:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="rq-h1">{t('hub.library.title')}</h1>
          <p className="rq-small mt-1 text-rq-muted" aria-live="polite">
            {mode === 'loading' && t('hub.library.loading')}
            {(mode === 'ready' || mode === 'indexing') && t('hub.library.sub', { n: numberFmt.format(total) })}
          </p>
        </div>
        {config?.jellyfinUrl && (
          <a href={config.jellyfinUrl} target="_blank" rel="noopener" className="rq-btn rq-btn-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Icons.ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              {t('hub.library.open')}
            </span>
          </a>
        )}
      </div>

      {mode === 'loading' && <PosterGridSkeleton count={12} />}

      {mode === 'ready' && (
        <>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6" role="list">
            {rows.map((row) => (
              <li key={`${row.mediaType}-${row.tmdbId}`}>
                <LibraryTile row={row} jellyfinUrl={config?.jellyfinUrl} onOpen={() => openDetail(row)} />
              </li>
            ))}
          </ul>
          {rows.length < total && rows.length >= limit && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => load(limit + PAGE, true)}
                disabled={loadingMore}
                className="rq-btn rq-btn-secondary rq-btn-wide"
              >
                {loadingMore ? t('hub.browse.loading') : t('hub.browse.more')}
              </button>
            </div>
          )}
        </>
      )}

      {mode === 'indexing' && (
        <EmptyState
          icon="Clock"
          title={t('hub.library.indexingTitle', { n: numberFmt.format(total) })}
          description={t('hub.library.indexingBody')}
          action={{ label: t('hub.trending.retry'), onClick: () => load(PAGE, false) }}
        />
      )}

      {mode === 'empty' && (
        <EmptyState
          icon="Library"
          title={t('hub.library.emptyTitle')}
          description={t('hub.library.emptyBody')}
          action={{ label: t('hub.library.emptyAction'), onClick: () => (window.location.href = '/') }}
        />
      )}

      {mode === 'error' && (
        <EmptyState
          icon="AlertCircle"
          title={t('hub.library.errorTitle')}
          description={t('hub.library.errorBody')}
          action={{ label: t('hub.trending.retry'), onClick: () => load(PAGE, false) }}
        />
      )}

      <DetailModal
        item={selectedItem}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        onRequest={() => {}}
        onRequestImprovement={handleRemarkClick}
      />

      <RemarkFormModal
        item={selectedItem}
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        onSuccess={handleRemarkSuccess}
      />

      <Toast message={toast?.message || ''} variant={toast?.variant} open={!!toast} onClose={() => setToast(null)} />
    </div>
  );
}

/** One library title: Jellyfin poster (public image endpoint, same as Reference "Just added") + caption. */
function LibraryTile({ row, jellyfinUrl, onOpen }: { row: LibraryRow; jellyfinUrl?: string; onOpen: () => void }) {
  const { t } = useLang();
  return (
    <button type="button" onClick={onOpen} className="group block w-full text-left">
      <div className="relative aspect-2/3 overflow-hidden rounded-rq bg-rq-surface transition-transform group-hover:scale-[1.02] group-active:scale-[0.98]">
        {jellyfinUrl ? (
          // Jellyfin images come from a runtime URL (not known at build time), so next/image is not used here;
          // width/height + aspect-ratio box keep the layout stable while it loads.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterUrl(row.jellyfinId, jellyfinUrl, 342)}
            alt=""
            width={228}
            height={342}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Icons.Film className="h-8 w-8 text-white/15" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="mt-2">
        <p className="rq-small line-clamp-1 font-medium text-white">{row.title}</p>
        <p className="mt-0.5 text-xs text-rq-muted">
          {row.year ?? ''}
          {row.mediaType === 'tv' && `${row.year ? ' · ' : ''}${t('hub.poster.series')}`}
        </p>
      </div>
    </button>
  );
}
