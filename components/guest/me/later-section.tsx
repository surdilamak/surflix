/**
 * My Surflix › Watch later: the signed-in viewer's Jellyfin "Watch later" playlist (library titles).
 * Posters, Watch ↗ per title and Remove (POST /api/viewer/later { save: false }). Signed out: one line
 * and Sign in. A Jellyfin failure (502) is said inline, with Retry. Long lists end in "Show {n} more".
 * API: GET /api/viewer/later (.planning/api/API-CONTRACT.md, IA stage 2).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { posterUrl, watchUrl } from '@/lib/jellyfin';
import { isSameTabPlay, titlePlayHref } from '@/lib/play-link';
import { MeSection } from './me-section';
import { SignInLine } from './following-section';

interface LaterItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  jellyfinId: string;
}

const FIRST = 12;

export function LaterSection() {
  const { t } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();
  const base = config?.jellyfinUrl ?? '';
  const [items, setItems] = useState<LaterItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/viewer/later', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const d: { items: LaterItem[] } = await r.json();
      setItems(d.items ?? []);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    if (viewer.status === 'in') load();
  }, [viewer.status, load]);

  async function remove(it: LaterItem) {
    const key = `${it.mediaType}:${it.tmdbId}`;
    setBusy(key);
    setFailed(null);
    try {
      if (viewer.isSaved(it.mediaType, it.tmdbId)) {
        // through the provider, so the Catalog toggle and the title page agree without a reload
        if (!(await viewer.toggleLater(it.mediaType, it.tmdbId))) throw new Error('later');
      } else {
        const r = await fetch('/api/viewer/later', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mediaType: it.mediaType, tmdbId: it.tmdbId, save: false }),
        });
        if (!r.ok) throw new Error(String(r.status));
      }
      setItems((prev) => prev.filter((p) => `${p.mediaType}:${p.tmdbId}` !== key));
    } catch {
      setFailed(key);
    } finally {
      setBusy(null);
    }
  }

  const shown = all ? items : items.slice(0, FIRST);

  return (
    <MeSection id="watch-later" title={t('hub.me.section.later')}>
      {viewer.status === 'out' && <SignInLine text={t('hub.me.later.signIn')} />}
      {viewer.status === 'in' && state === 'loading' && <div className="rq2-skel h-24" aria-hidden="true" />}
      {viewer.status === 'in' && state === 'error' && (
        <div role="alert">
          <p className="rq2-empty-sentence">{t('hub.me.errorTitle')}</p>
          <button type="button" className="rq-btn rq-btn-secondary mt-4" onClick={load}>{t('hub.me.retry')}</button>
        </div>
      )}
      {viewer.status === 'in' && state === 'ready' && items.length === 0 && (
        <p className="rq2-small text-rq-muted">{t('hub.me.later.empty')}</p>
      )}
      {viewer.status === 'in' && state === 'ready' && items.length > 0 && (
        <>
          <ul className="rq-posters">
            {shown.map((it) => {
              const key = `${it.mediaType}:${it.tmdbId}`;
              // one rule for every Play link (lib/play-link.ts): handoff on -> same tab, "Play {title}", no ↗
              const play = titlePlayHref(it.jellyfinId, config, '');
              return (
                <li key={key} className="rq2-later">
                  <span className="rq2-poster-art">
                    {base ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={posterUrl(it.jellyfinId, base, 342)} alt="" width={228} height={342} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    ) : (
                      <span className="rq2-poster-missing" aria-hidden="true">{it.title}</span>
                    )}
                  </span>
                  <span className="rq2-poster-title">{it.title}</span>
                  <span className="rq2-poster-meta">
                    {[it.year, it.mediaType === 'tv' ? t('hub.poster.series') : t('hub.poster.movie')].filter(Boolean).join(' · ')}
                  </span>
                  <span className="rq2-later-actions">
                    {isSameTabPlay(play) ? (
                      <a className="rq2-textbtn rq2-textbtn--edge" href={play} aria-label={t('hub.title.play.aria', { title: it.title })}>
                        {t('hub.home3.play')}
                      </a>
                    ) : (
                      <a
                        className="rq2-textbtn rq2-textbtn--edge"
                        href={base ? watchUrl(it.jellyfinId, base) : '#'}
                        target="_blank"
                        rel="noopener"
                        aria-label={`${t('nav.watch')}: ${it.title} ${t('pb.newTab')}`}
                      >
                        {t('nav.watch')}
                        <ArrowUpRight aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      className="rq2-textbtn"
                      onClick={() => remove(it)}
                      disabled={busy === key}
                      aria-label={`${t('hub.me.later.remove')}: ${it.title}`}
                    >
                      {t('hub.me.later.remove')}
                    </button>
                  </span>
                  {failed === key && <span className="rq2-small rq2-problem-text" role="alert">{t('hub.follow.error')}</span>}
                </li>
              );
            })}
          </ul>
          {items.length > shown.length && (
            <button type="button" className="rq2-textbtn rq2-textbtn--edge mt-4" onClick={() => setAll(true)}>
              {t('hub.me.showMore', { n: items.length - shown.length })}
            </button>
          )}
        </>
      )}
    </MeSection>
  );
}
