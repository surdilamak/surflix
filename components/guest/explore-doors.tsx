/**
 * Explore, "three doors into the same library" (SITEWIDE-DIRECTION §5, reworked after owner feedback: the three
 * doors must all be visible when the page opens). ONE_DOMAIN only; the flag-off page keeps ExploreView
 * (explore-card.tsx).
 *
 *  0. PageHeader: title, lead, one meta line with the three counts.
 *  1-3. Three equal cards on the surface colour, one row from 1024 (art on top), stacked rows below:
 *     - 768–1023: art on the left (55%), words on the right, all three in the first 1024px screen;
 *     - phones: compact cards; doors 1 and 3 put a 2:3 thumbnail beside the words, door 2 keeps its lane full
 *       width (a snap scroller) so the order still reads. The three headings fit the first 844px screen.
 *     Each card (round 2 controls, C5 + Uli M1): art, a plain heading, lead (from 768), one fact line, one grey CTA to
 *     the door's index on a shared baseline. The featured item is a text link on the fact line. No orange on Explore.
 *     1. Connections: the poster pair with its relationship dot and label; the fact "A (year) · Pays homage to · B
 *        (year) →" opens the `from` title's film map; "Browse connections" goes to the Connections index.
 *     2. Watch in order: the saga lane as a numbered track (SagaTrack) in the saga's curated opening order; the fact
 *        opens that saga; "See all N sagas" goes to the index.
 *     3. Galaxy: the still; "Open the Galaxy" (the Galaxy is its own index).
 * Loading: the art slots hold their final size. Failure (/api/explore down): headings, leads and buttons still
 * render, the pair and the lane collapse (no empty box, no placeholder fact); the Galaxy still is static.
 * Motion: data-rv reveals only (components/reveal.tsx; .lc-root scopes them), off under reduced motion.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { useLang } from '@/components/connections/lang-provider';
import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { posterUrl } from '@/lib/jellyfin';
import { PageHeader } from './page-header';
import { SagaTrack } from './saga-track';
import './explore-doors.css';

interface Poster {
  tmdbId: number;
  mediaType: string;
  title: string;
  jellyfinId: string;
  year?: number | null;
}
interface Pair {
  from: Poster;
  to: Poster;
  relationship: string;
  reasonEn: string;
  reason: string | null;
}
interface Data {
  counts: { connections: number; titlesWithConnections: number; sagas: number } | null;
  previews: {
    connections: Poster[];
    saga: { id: string; name: string; order?: 'story' | 'release'; items: Poster[]; itemsRelease?: Poster[] } | null;
    pair?: Pair | null;
  };
}

const REL_OUT: Record<string, string> = { homage: 'rel.homage.out', inspired: 'rel.inspired.out', visual: 'rel.visual.out', remake: 'rel.remake.out' };
const LANE_MAX = 10;
const LANE_SAVE_DATA = 4;

/** a 2:3 poster over the raised colour; decorative (alt ""), the link around it names the title */
function Art({ p, base, width }: { p: Poster; base: string; width: number }) {
  return (
    <span className="xd-frame">
      {base && p.jellyfinId ? (
        // Jellyfin images come from the media host, outside next/image's config (as on Home); the frame's
        // aspect-ratio reserves the box, so nothing shifts while it loads. First screen, so eager.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={posterUrl(p.jellyfinId, base, width * 2)} alt="" width={width} height={Math.round(width * 1.5)} decoding="async" />
      ) : (
        <span className="xd-frame-title" aria-hidden="true">{p.title}</span>
      )}
    </span>
  );
}

const withYear = (p: Poster) => (p.year ? `${p.title} (${p.year})` : p.title);

export function ExploreDoors() {
  const { t, lang } = useLang();
  const { referenceHref } = usePortal();
  const config = useAppConfig();
  const base = config?.jellyfinUrl ?? '';
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saveData, setSaveData] = useState(false);

  useEffect(() => {
    fetch('/api/explore')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Data) => {
        setData(d);
        setState('ready');
      })
      .catch(() => setState('error'));
    const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (c?.saveData) setSaveData(true);
  }, []);

  const fmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US');
  const c = data?.counts ?? null;
  const pair = data?.previews.pair ?? null;
  const saga = data?.previews.saga ?? null;
  const loading = state === 'loading';
  const rel = pair ? t(REL_OUT[pair.relationship] ?? 'rel.visual.out') : '';
  // the lane follows the saga's curated opening order, the one its page opens on (owner decision 3)
  const release = saga?.order === 'release' && !!saga.itemsRelease?.length;
  const laneItems = saga ? (release ? saga.itemsRelease! : saga.items) : [];
  const lane = laneItems.slice(0, saveData ? LANE_SAVE_DATA : LANE_MAX);
  const mapHref = pair ? referenceHref(`/${pair.from.mediaType}/${pair.from.tmdbId}`) : referenceHref('/');
  const sagaHref = saga ? referenceHref(`/timeline/${encodeURIComponent(saga.id)}`) : referenceHref('/timeline');

  return (
    <div className="xd lc-root">
      <Reveal />
      <div className="rq-wrap">
        <PageHeader
          title={t('hub.explore.title')}
          lead={t('hub.explore.subtitle')}
          meta={c ? t('hub.explore.meta', { c: fmt.format(c.connections), s: fmt.format(c.sagas), t: fmt.format(c.titlesWithConnections) }) : undefined}
        />
      </div>

      <div className="rq-wrap">
        <ul className="xd-doors" role="list">
          {/* Door 1: Connections */}
          <li className="xd-card xd-card--pair" data-rv data-art={loading || pair ? '' : undefined}>
            {(loading || pair) && (
              <div className="xd-stage">
                {pair ? (
                  <>
                    <span className="xd-pair-label" data-rel={pair.relationship}>
                      <span className="xd-pair-dot" aria-hidden="true" />
                      {rel}
                    </span>
                    <div className="xd-pair" data-rel={pair.relationship}>
                      <Link href={`/title/${pair.from.mediaType}/${pair.from.tmdbId}`} className="xd-tile xd-pair-back" aria-label={withYear(pair.from)}>
                        <Art p={pair.from} base={base} width={160} />
                      </Link>
                      <Link href={`/title/${pair.to.mediaType}/${pair.to.tmdbId}`} className="xd-tile xd-pair-front" aria-label={withYear(pair.to)}>
                        <Art p={pair.to} base={base} width={140} />
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="xd-pair xd-pair--wait" aria-hidden="true">
                    <span className="xd-pair-back"><span className="xd-frame rq2-skel" /></span>
                    <span className="xd-pair-front"><span className="xd-frame rq2-skel" /></span>
                  </div>
                )}
              </div>
            )}
            <div className="xd-body">
              <h2 className="t-heading xd-h">{t('hub.explore.connections.name')}</h2>
              <p className="xd-lead">{t('hub.explore.connections.desc')}</p>
              {pair && (
                // the featured pair is one click away as a text link (Uli M1); the button goes to the index
                <p className="xd-fact">
                  <a href={mapHref} className="xd-fact-link">
                    {t('hub.explore.pair.fact', { from: pair.from.title, fromYear: pair.from.year ?? '', rel, to: pair.to.title, toYear: pair.to.year ?? '' }).replace(/ \(\)/g, '')}
                    <ArrowRight aria-hidden="true" />
                  </a>
                </p>
              )}
              <div className="xd-actions">
                <a href={referenceHref('/')} className="btn btn--secondary">{t('hub.explore.pair.cta2')}</a>
              </div>
            </div>
          </li>

          {/* Door 2: Watch in order */}
          <li className="xd-card xd-card--order" data-rv data-art={loading || lane.length > 0 ? '' : undefined}>
            {(loading || lane.length > 0) && (
              <div className="xd-stage xd-stage--lane">
                {lane.length > 0 && saga ? (
                  <>
                  <span className="xd-pair-label xd-lane-label">{saga.name}</span>
                  <SagaTrack
                    className="xd-track"
                    scroll
                    eager
                    label={saga.name}
                    total={laneItems.length}
                    items={lane.map((p) => ({
                      key: `${p.mediaType}:${p.tmdbId}`,
                      title: p.title,
                      src: base && p.jellyfinId ? posterUrl(p.jellyfinId, base, 160) : null,
                    }))}
                  />
                  </>
                ) : (
                  <div className="xd-lane-wait" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, i) => <span key={i} className="rq2-skel" />)}
                  </div>
                )}
              </div>
            )}
            <div className="xd-body">
              <h2 className="t-heading xd-h">{t('hub.explore.order.name')}</h2>
              <p className="xd-lead">{t('hub.explore.order.desc3')}</p>
              {saga && (
                <p className="xd-fact">
                  <a href={sagaHref} className="xd-fact-link">
                    {t(release ? 'hub.explore.order.factRelease' : 'hub.explore.order.fact', { name: saga.name, n: fmt.format(laneItems.length) })}
                    <ArrowRight aria-hidden="true" />
                  </a>
                </p>
              )}
              <div className="xd-actions">
                <a href={referenceHref('/timeline')} className="btn btn--secondary">
                  {c ? t('hub.explore.order.cta2', { n: fmt.format(c.sagas) }) : t('hub.explore.order.cta3')}
                </a>
              </div>
            </div>
          </li>

          {/* Door 3: Galaxy */}
          <li className="xd-card xd-card--sky" data-rv data-art="">
            <div className="xd-stage xd-stage--sky">
              {/* the still of the sky; in the first screen, so not lazy */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="xd-sky-img" src="/images/explore-galaxy.webp" alt={t('hub.explore.galaxy.alt')} width={2400} height={1500} decoding="async" />
            </div>
            <div className="xd-body">
              <h2 className="t-heading xd-h">{t('hub.explore.galaxy.name')}</h2>
              <p className="xd-lead">{t('hub.explore.galaxy.desc3')}</p>
              {c && <p className="xd-fact">{t('hub.explore.galaxy.fact', { t: fmt.format(c.titlesWithConnections), c: fmt.format(c.connections) })}</p>}
              <div className="xd-actions">
                {/* going somewhere is never orange (round 2, C2.7): the three doors share one button */}
                <a href={referenceHref('/galaxy')} className="btn btn--secondary">{t('hub.explore.galaxy.cta')}</a>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>
  );
}
