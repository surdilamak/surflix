/**
 * Explore, "three doors into the same library" (SITEWIDE-DIRECTION §5). ONE_DOMAIN only; the flag-off page keeps
 * ExploreView (explore-card.tsx).
 *
 *  0. PageHeader: title, lead, one meta line with the three counts.
 *  1. Connections (on the room): the poster pair with its relationship dot and label, then heading, lead, the fact
 *     ("A (year) · Borrows the look of · B (year)") with that row's short reason, "Open the map" (the `from`
 *     title's film map, the same /explore/connections/{type}/{id} path the title page links to) and a quiet link.
 *  2. Watch in order (a full-bleed surface band): text, then the saga lane in story order, numbered, up to 10
 *     posters, ending in a right-edge fade when they do not fit (phones: a horizontal snap scroller). Save-Data: 4.
 *  3. Galaxy (on the room): the still, full content width (21:9 from 1024, 16:10 below), the text over its bottom
 *     left on a scrim from 768, below it on phones. "Open the Galaxy" is the page's one orange button.
 *  4. New on Surflix: the 6 newest titles as a poster shelf, with See all.
 * Loading: the art slots hold their final size. Failure (/api/explore down): headings, leads and buttons still
 * render, the art slots and facts collapse (no empty box, no placeholder fact).
 * Motion: data-rv reveals (components/reveal.tsx; the page root carries .lc-root, which scopes them); the pair's
 * scroll-linked settle is the only scroll effect; reduced motion turns both off.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { useLang } from '@/components/connections/lang-provider';
import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { posterUrl } from '@/lib/jellyfin';
import { PageHeader } from './page-header';
import { SectionHeader } from './section-header';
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
    saga: { id: string; name: string; items: Poster[] } | null;
    pair?: Pair | null;
    newest?: Poster[];
  };
}

const REL_OUT: Record<string, string> = { homage: 'rel.homage.out', inspired: 'rel.inspired.out', visual: 'rel.visual.out', remake: 'rel.remake.out' };
const LANE_MAX = 10;
const LANE_SAVE_DATA = 4;

/** a 2:3 poster over the surface colour; decorative (alt ""), the surrounding text names it */
function Art({ p, base, width, eager }: { p: Poster; base: string; width: number; eager?: boolean }) {
  return (
    <span className="xd-frame">
      {base && p.jellyfinId ? (
        // Jellyfin images come from the media host, outside next/image's config (as on Home); the frame's
        // aspect-ratio reserves the box, so nothing shifts while it loads.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={posterUrl(p.jellyfinId, base, width * 2)} alt="" width={width} height={Math.round(width * 1.5)} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <span className="xd-frame-title" aria-hidden="true">{p.title}</span>
      )}
    </span>
  );
}

const withYear = (p: Poster) => (p.year ? `${p.title} (${p.year})` : p.title);

/** data-overflow when the lane's posters do not all fit, so the right-edge fade only shows when something is cut */
function useOverflow<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setOver(el.scrollWidth > el.clientWidth + 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    check();
    return () => ro.disconnect();
  });
  return [ref, over] as const;
}

export function ExploreDoors() {
  const { t, lang } = useLang();
  const { referenceHref } = usePortal();
  const config = useAppConfig();
  const base = config?.jellyfinUrl ?? '';
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saveData, setSaveData] = useState(false);
  const [laneRef, laneOver] = useOverflow<HTMLOListElement>();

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
  const newest = data?.previews.newest ?? [];
  const loading = state === 'loading';
  const rel = pair ? t(REL_OUT[pair.relationship] ?? 'rel.visual.out') : '';
  const reason = pair ? (lang === 'id' && pair.reason ? pair.reason : pair.reasonEn) : '';
  const lane = saga ? saga.items.slice(0, saveData ? LANE_SAVE_DATA : LANE_MAX) : [];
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

      {/* Door 1: Connections */}
      <section className="rq-wrap xd-door xd-door--pair" aria-labelledby="xd-conn" data-art={loading || pair ? '' : undefined}>
        {(loading || pair) && (
          // data-rv sits on blocks that exist from the first render: Reveal only observes what is there at mount
          <div className="xd-pair-col" data-rv>
            {pair ? (
              <div className="xd-pair" data-rel={pair.relationship}>
                <span className="xd-pair-label">
                  <span className="xd-pair-dot" aria-hidden="true" />
                  {rel}
                </span>
                <Link href={`/title/${pair.from.mediaType}/${pair.from.tmdbId}`} className="xd-tile xd-pair-back" aria-label={withYear(pair.from)}>
                  <Art p={pair.from} base={base} width={240} />
                </Link>
                <Link href={`/title/${pair.to.mediaType}/${pair.to.tmdbId}`} className="xd-tile xd-pair-front" aria-label={withYear(pair.to)}>
                  <Art p={pair.to} base={base} width={200} />
                </Link>
              </div>
            ) : (
              <div className="xd-pair xd-pair--wait" aria-hidden="true">
                <span className="xd-pair-back"><span className="xd-frame rq2-skel" /></span>
                <span className="xd-pair-front"><span className="xd-frame rq2-skel" /></span>
              </div>
            )}
          </div>
        )}
        <div className="xd-text" data-rv>
          <h2 id="xd-conn" className="t-title">{t('hub.explore.connections.name')}</h2>
          <p className="t-lead xd-lead">{t('hub.explore.connections.desc')}</p>
          {pair && (
            <>
              <p className="t-small xd-fact">
                {t('hub.explore.pair.fact', { from: pair.from.title, fromYear: pair.from.year ?? '', rel, to: pair.to.title, toYear: pair.to.year ?? '' }).replace(/ \(\)/g, '')}
              </p>
              {reason && <p className="t-small xd-reason">{reason}</p>}
            </>
          )}
          <div className="xd-actions">
            <a href={mapHref} className="btn btn--secondary btn--lg">{t('hub.explore.pair.cta')}</a>
            <a href={referenceHref('/')} className="btn btn--quiet xd-more">
              {t('hub.explore.all.connections')}
              <ArrowRight aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Door 2: Watch in order, on its own ground */}
      <section className="xd-band" aria-labelledby="xd-order">
        <div className="rq-wrap">
          <div className="xd-text xd-text--wide" data-rv>
            <h2 id="xd-order" className="t-title">{t('hub.explore.order.name')}</h2>
            <p className="t-lead xd-lead">{t('hub.explore.order.desc')}</p>
            {saga && <p className="t-small xd-fact">{t('hub.explore.order.fact', { name: saga.name, n: fmt.format(saga.items.length) })}</p>}
          </div>
          <div data-rv>
          {loading && (
            <ol className="xd-lane" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="xd-step"><span className="xd-frame rq2-skel" /></li>
              ))}
            </ol>
          )}
          {lane.length > 0 && (
            <ol ref={laneRef} className="xd-lane" data-overflow={laneOver ? '' : undefined} aria-label={saga?.name}>
              {lane.map((p, i) => (
                <li key={`${p.mediaType}:${p.tmdbId}`} className="xd-step">
                  <Art p={p} base={base} width={107} />
                  <span className="t-micro xd-step-n" aria-hidden="true">{i + 1}</span>
                  <span className="sr-only">{`${i + 1}. ${p.title}`}</span>
                </li>
              ))}
            </ol>
          )}
          </div>
          <div className="xd-actions" data-rv>
            <a href={sagaHref} className="btn btn--secondary btn--lg">{t('hub.explore.order.cta')}</a>
            <a href={referenceHref('/timeline')} className="btn btn--quiet xd-more">
              {c ? t('hub.explore.all.sagas', { n: fmt.format(c.sagas) }) : t('hub.explore.order.name')}
              <ArrowRight aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Door 3: Galaxy */}
      <section className="rq-wrap xd-door xd-door--sky" aria-labelledby="xd-sky">
        <div className="xd-sky" data-rv>
          {/* the still of the sky; lazy, it is below the fold */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="xd-sky-img" src="/images/explore-galaxy.webp" alt={t('hub.explore.galaxy.alt')} width={1200} height={600} loading="lazy" decoding="async" />
          <div className="xd-sky-text">
            <h2 id="xd-sky" className="t-title">{t('hub.explore.galaxy.name')}</h2>
            <p className="t-lead xd-lead">{t('hub.explore.galaxy.desc3')}</p>
            {c && <p className="t-small xd-fact">{t('hub.explore.galaxy.fact', { t: fmt.format(c.titlesWithConnections), c: fmt.format(c.connections) })}</p>}
            <div className="xd-actions">
              <a href={referenceHref('/galaxy')} className="btn btn--primary btn--lg">{t('hub.explore.galaxy.cta')}</a>
            </div>
          </div>
        </div>
      </section>

      {/* New on Surflix: the poster shelf */}
      {(loading || newest.length > 0) && (
        <section className="rq-wrap xd-door xd-shelf" aria-labelledby="xd-new">
          <SectionHeader id="xd-new" title={t('hub.explore.newStrip3')} seeAll={{ href: '/catalog?sort=added', label: t('hub.sec.seeAll') }} />
          <ul className="xd-shelf-row" role="list" data-rv>
            {loading
              ? Array.from({ length: 6 }, (_, i) => (
                  <li key={i} aria-hidden="true"><span className="xd-frame rq2-skel" /></li>
                ))
              : newest.map((p, i) => (
                  <li key={`${p.mediaType}:${p.tmdbId}`} data-rv-item style={{ ['--i' as string]: i }}>
                    <Link href={`/title/${p.mediaType}/${p.tmdbId}`} className="xd-tile">
                      <Art p={p} base={base} width={200} />
                      <span className="xd-cap">
                        <span className="xd-cap-title">{p.title}</span>
                        {p.year ? <span className="xd-cap-year">{p.year}</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
          </ul>
        </section>
      )}
    </div>
  );
}
