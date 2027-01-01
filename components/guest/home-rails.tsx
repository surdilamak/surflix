/**
 * Rail helpers shared by Home v3 (components/guest/home-v3.tsx): one poster rail from /api/browse, the 300ms
 * skeleton delay, the rail skeleton and the inline error + Retry. They used to live in the stage 2 Home
 * (home-view.tsx), which was removed with the rollout flags (2027-01).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import type { BrowseItem } from '@/components/guest/browse-view';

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
