/**
 * Explore index (IA stage 2, S2-06, Figma 61:3198): three cards, each a live window into one Reference
 * view, plus a one-line bridge to what is new.
 *
 *  - Card: full-bleed preview 200px high, then name (heading) · description (lead, muted) · count
 *    (small, muted) at 24px padding. The whole card is one link (to today's Reference pages).
 *  - Connections preview: a strip of posters from one real cluster (`previews.connections`).
 *  - Watch in order preview: that saga's lane in story order, numbered (`previews.saga`).
 *  - Galaxy preview: a still of the sky (public/images/explore-galaxy.webp, captured once from
 *    /referensi/galaxy at 1440; refresh it by hand when Galaxy changes a lot, plan §9 item 5).
 *  - Counts only when `counts` is non-null: all three cards or none (review Q4).
 * Relationship colours and the Explore spectacle start here, not before (CREATIVE-DIRECTION §4.6).
 *
 * API: GET /api/explore (.planning/api/API-CONTRACT.md, IA stage 2).
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { posterUrl } from '@/lib/jellyfin';
import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useLang } from '@/components/connections/lang-provider';

interface ExplorePoster {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  jellyfinId: string;
}

export interface ExploreData {
  counts: { connections: number; titlesWithConnections: number; sagas: number } | null;
  previews: { connections: ExplorePoster[]; saga: { id: string; name: string; items: ExplorePoster[] } | null };
}

/** `fluid`: the column sets the width and the poster keeps 2:3 (the Watch in order strip). */
function Poster({ p, base, h, fluid }: { p: ExplorePoster; base: string; h: number; fluid?: boolean }) {
  const w = Math.round((h * 2) / 3);
  return (
    <span className="rq2-ex-poster" style={fluid ? undefined : { width: w, height: h }}>
      {base ? (
        // Jellyfin poster from a runtime URL; width/height keep the strip from shifting while it loads
        // eslint-disable-next-line @next/next/no-img-element
        <img src={posterUrl(p.jellyfinId, base, 240)} alt="" width={w} height={h} loading="lazy" decoding="async" />
      ) : (
        <span className="rq2-ex-missing">{p.title}</span>
      )}
    </span>
  );
}

function ExploreCard({
  href,
  name,
  desc,
  count,
  preview,
  previewLabel,
}: {
  href: string;
  name: string;
  desc: string;
  count: string | null;
  preview: React.ReactNode;
  /** what the preview shows, for screen readers (the posters themselves are decorative) */
  previewLabel?: string;
}) {
  return (
    <li className="rq2-ex-card">
      <a href={href} className="rq2-ex-link">
        <span className="rq2-ex-preview" aria-hidden={previewLabel ? undefined : true}>
          {preview}
          {previewLabel && <span className="sr-only">{previewLabel}</span>}
        </span>
        <span className="rq2-ex-text">
          <span className="rq2-heading rq2-ex-name">
            {name}
            <ArrowRight className="rq2-ex-arrow" aria-hidden="true" />
          </span>
          <span className="rq2-ex-desc">{desc}</span>
          {count && <span className="rq2-small rq2-ex-count">{count}</span>}
        </span>
      </a>
    </li>
  );
}

export function ExploreView() {
  const { t, lang } = useLang();
  const { referenceHref } = usePortal();
  const config = useAppConfig();
  const [data, setData] = useState<ExploreData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const base = config?.jellyfinUrl ?? '';

  useEffect(() => {
    fetch('/api/explore')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: ExploreData) => {
        setData(d);
        setState('ready');
      })
      // no data: the cards still link, with no counts and an empty window
      .catch(() => setState('error'));
  }, []);

  const fmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US');
  const c = data?.counts ?? null;
  const cluster = data?.previews.connections ?? [];
  const saga = data?.previews.saga ?? null;
  const waiting = state === 'loading';

  return (
    <div className="rq-wrap pb-16 pt-6 md:pt-10">
      <h1 className="rq2-title">{t('hub.explore.title')}</h1>

      <ul className="rq2-ex-grid mt-6 md:mt-10">
        <ExploreCard
          href={referenceHref('/')}
          name={t('hub.explore.connections.name')}
          desc={t('hub.explore.connections.desc')}
          count={c ? t('hub.explore.count.connections', { n: fmt.format(c.connections), t: fmt.format(c.titlesWithConnections) }) : null}
          preview={
            waiting ? (
              <span className="rq2-skel rq2-ex-skel" />
            ) : (
              <span className="rq2-ex-sheet">
                {cluster.map((p, i) => (
                  <span key={`${p.mediaType}:${p.tmdbId}`} className="rq2-ex-sheet-cell" data-row={i % 2}>
                    <Poster p={p} base={base} h={152} />
                  </span>
                ))}
              </span>
            )
          }
        />
        <ExploreCard
          href={saga ? referenceHref(`/timeline/${encodeURIComponent(saga.id)}`) : referenceHref('/timeline')}
          name={t('hub.explore.order.name')}
          desc={t('hub.explore.order.desc')}
          count={c ? t('hub.explore.count.sagas', { n: fmt.format(c.sagas) }) : null}
          previewLabel={saga ? saga.name : undefined}
          preview={
            waiting ? (
              <span className="rq2-skel rq2-ex-skel" />
            ) : saga ? (
              <span className="rq2-ex-lane">
                <span className="rq2-ex-lane-name" aria-hidden="true">{saga.name}</span>
                <span className="rq2-ex-lane-row" aria-hidden="true">
                  {saga.items.map((p, i) => (
                    <span key={`${p.mediaType}:${p.tmdbId}`} className="rq2-ex-lane-step">
                      <Poster p={p} base={base} h={112} fluid />
                      <span className="rq2-ex-lane-n">{i + 1}</span>
                    </span>
                  ))}
                </span>
              </span>
            ) : null
          }
        />
        <ExploreCard
          href={referenceHref('/galaxy')}
          name={t('hub.explore.galaxy.name')}
          desc={t('hub.explore.galaxy.desc')}
          count={c ? t('hub.explore.count.titles', { n: fmt.format(c.titlesWithConnections) }) : null}
          preview={
            // a still of the sky; decorative, the card's words say what it is
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rq2-ex-sky" src="/images/explore-galaxy.webp" alt="" width={800} height={364} loading="lazy" decoding="async" />
          }
        />
      </ul>

      <div className="rq2-ex-strip mt-10">
        <p className="rq2-lead">{t('hub.explore.newStrip')}</p>
        <Link href="/browse?scope=on&sort=new" className="rq-btn rq-btn-secondary">
          {t('hub.explore.newStrip.cta')}
        </Link>
      </div>
    </div>
  );
}
