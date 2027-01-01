/**
 * Film map, IA stage 2 round 2 (frames 75:3654 at 1440, 75:3897 at 390), option B:
 * the 3D Blu-ray stage and its behaviour are unchanged (ConnectionGraph with `v2`, which only
 * reskins the panel, legend and controls around the canvas). Around it: a header with the lens
 * switch on the right, then "All N connections" as dark cards, six at first and "Show n more".
 *
 * Data is fetched by film-map-page.tsx and passed in, so v1 and v2 share one loading path.
 */
'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { usePortal } from '@/lib/hooks/use-portal';
import { watchUrl } from '@/lib/jellyfin';
import { posterOf, REL_VAR } from '@/lib/portal-data';
import type { SagaHere } from '@/lib/connections';
import type { GraphData } from '../connection-graph';
import { useLang } from '../lang-provider';
import { useViewer } from '../viewer-provider';
import { WatchButton } from '../watch-link';
import { ExploreLens } from './explore-lens';
import { PageHeader } from '@/components/guest/page-header';
import { useOneDomain } from '@/components/one-domain-context';

const ConnectionGraph = dynamic(() => import('../connection-graph').then((m) => m.ConnectionGraph), {
  ssr: false,
  loading: () => <div className="rx-fm-stage rx-fm-stage--busy" aria-busy="true" />,
});

export interface LibTitle {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
  jellyfinId: string | null;
  directors: string | null;
}

const FIRST = 6;

export function FilmMapV2({
  data,
  lib,
  error,
  jellyfinUrl,
  serverId,
  ready,
}: {
  data: (GraphData & { saga?: SagaHere | null }) | null;
  lib: LibTitle | null;
  error: boolean;
  jellyfinUrl?: string;
  serverId?: string;
  ready: boolean;
}) {
  const { t, rel, reason } = useLang();
  const { portalPath } = usePortal();
  const viewer = useViewer();
  const [all, setAll] = useState(false);
  const one = useOneDomain();
  const home = portalPath('') || '/';
  // ONE_DOMAIN (round 2, C2.4/C2.5): the shared control family; flag off keeps the rx-* classes
  const btn2 = one ? 'btn btn--secondary' : 'rx-btn';
  const quiet = one ? 'btn btn--quiet' : 'rx-btn rx-btn--text';

  const kicker = one ? (
    <a className="link-back" href={home}>
      <ArrowLeft aria-hidden="true" />
      {t('rx.fm.kicker')}
    </a>
  ) : (
    <a className="rx-kicker" href={home}>
      {t('rx.fm.kicker')}
    </a>
  );

  if (error) {
    return (
      <div className="rx-page">
        <div className="rx-state" role="alert">
          <p style={{ margin: 0 }}>{t('rx.error')}</p>
          <button type="button" className={btn2} style={{ marginTop: 12 }} onClick={() => window.location.reload()}>
            {t('rx.retry')}
          </button>
        </div>
      </div>
    );
  }

  // loading: the same blocks as the page, so nothing jumps when the data lands
  if (!data || !ready) {
    return (
      <div className="rx-page" aria-busy="true">
        <div className="rx-head">
          <div className="rx-head-copy">
            <span className="rx-skel" style={{ display: 'block', width: 120, height: 20 }} />
            <span className="rx-skel" style={{ display: 'block', width: 'min(320px, 80%)', height: 40, marginTop: 12 }} />
            <span className="rx-skel" style={{ display: 'block', width: 'min(360px, 90%)', height: 18, marginTop: 8 }} />
          </div>
        </div>
        <div className="rx-fm-stage rx-fm-stage--busy" />
      </div>
    );
  }

  const meta = (year: number | null | undefined, mediaType: string, n: number | null) => {
    const dirs = (lib?.directors ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
      .slice(0, 2);
    return [
      year ? String(year) : null,
      mediaType === 'tv' ? t('tl.series') : t('rx.movie'),
      dirs.length ? t('rx.fm.dir', { name: dirs.join(' & ') }) : null,
      n === null ? null : n === 1 ? t('rx.count1') : t('rx.count', { n }),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  // ── in the library, no map yet
  if (data.nodes.length === 0) {
    return (
      <div className={one ? 'rx-page rx-page--one' : 'rx-page'}>
        {one ? (
          <PageHeader before={kicker} title={lib ? lib.title : t('detail.nomapTitle')} meta={lib ? meta(lib.year, lib.mediaType, null) : undefined} />
        ) : (
        <header className="rx-head">
          <div className="rx-head-copy">
            {kicker}
            <h1 className="rx-title">{lib ? lib.title : t('detail.nomapTitle')}</h1>
            {lib && <p className="rx-meta">{meta(lib.year, lib.mediaType, null)}</p>}
          </div>
        </header>
        )}
        <div className="rx-tile rx-fm-nomap">
          {lib && <h2 className="rx-h2">{t('detail.nomapTitle')}</h2>}
          <p className="rx-fm-nomap-body">{t('detail.nomapBody')}</p>
          <div className="rx-fm-actions">
            {/* signed out the bar's Get access is the one accent, so Watch only appears once signed in */}
            {lib?.jellyfinId && jellyfinUrl && viewer.status === 'in' && (
              <WatchButton href={watchUrl(lib.jellyfinId, jellyfinUrl, serverId)} className={one ? 'btn btn--primary btn--lg' : 'rx-btn rx-btn--main rx-btn--primary'} item={lib.jellyfinId} arrow>
                {t('detail.watch')}
              </WatchButton>
            )}
            <a className={quiet} href={home}>
              {t('rx.tl.browse')}
              <ArrowRight aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  const source = data.nodes[0];
  const targets = new Map(data.nodes.slice(1).map((n) => [n.id, n]));
  const rows = data.edges.filter((e) => targets.has(e.to));
  const shown = all ? rows : rows.slice(0, FIRST);
  const film = `${source.mediaType}:${source.tmdbId}`;

  return (
    <div className={one ? 'rx-page rx-page--one' : 'rx-page'}>
      {one ? (
        <PageHeader
          lens
          before={kicker}
          title={source.title}
          meta={meta(source.year, source.mediaType, data.edges.length)}
          aside={<ExploreLens current="map" film={film} sagaId={data.saga?.id} />}
        />
      ) : (
      <header className="rx-head">
        <div className="rx-head-copy">
          {kicker}
          <h1 className="rx-title">{source.title}</h1>
          <p className="rx-meta">{meta(source.year, source.mediaType, data.edges.length)}</p>
        </div>
        <ExploreLens current="map" film={film} sagaId={data.saga?.id} />
      </header>
      )}

      <ConnectionGraph data={data} jellyfinUrl={jellyfinUrl} serverId={serverId} portalPath={portalPath} v2 />

      <section className="rx-section rx-fm-all" aria-labelledby="rx-fm-all-h">
        <h2 className="rx-h2" id="rx-fm-all-h">
          {t('rx.fm.all', { n: rows.length })}
        </h2>
        <ul className="rx-fm-cards" id="rx-fm-cards">
          {shown.map((e) => {
            const n = targets.get(e.to)!;
            const src = posterOf(n, jellyfinUrl, 240);
            const mapLink = (n.refCount ?? 0) > 0 ? portalPath(`/${n.mediaType}/${n.tmdbId}`) || '/' : null;
            const seen = viewer.isWatched(n.mediaType, n.tmdbId);
            return (
              <li key={e.to} className="rx-fm-card">
                <span className="rx-fm-poster">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" loading="lazy" decoding="async" />
                  )}
                  {seen && (
                    <span className="rx-sseen" role="img" aria-label={t('viewer.watched')} title={t('viewer.watched')}>
                      ✓
                    </span>
                  )}
                </span>
                <div className="rx-fm-card-copy">
                  <p className="rx-fm-kicker">
                    <span className="rx-dot" style={{ '--c': REL_VAR[e.relationship] } as React.CSSProperties} aria-hidden="true" />
                    {rel(e.relationship, e.direction, e.kind)}
                  </p>
                  <h3 className="rx-fm-card-name">
                    {mapLink ? (
                      <a className="rx-stretch" href={mapLink}>
                        {n.title}
                      </a>
                    ) : (
                      n.title
                    )}
                    {n.year ? <small>{n.year}</small> : null}
                  </h3>
                  <p className="rx-fm-card-text">{reason(e)}</p>
                </div>
              </li>
            );
          })}
        </ul>
        {rows.length > FIRST && !all && (
          <button type="button" className={`${btn2} rx-fm-more`} aria-controls="rx-fm-cards" onClick={() => setAll(true)}>
            {t('rx.fm.more', { n: rows.length - FIRST })}
          </button>
        )}
      </section>
    </div>
  );
}
