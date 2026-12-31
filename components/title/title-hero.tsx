/**
 * Title page hero (TITLE-PAGE.md "Hero", Dimas M1-M3; frames 152-5132, 151-4835, 162-7777, 162-8157).
 * Server component.
 *
 * DOM order (also the tab order): backdrop (decorative), poster (decorative), type word, H1, facts line,
 * status tile, synopsis, Copy link. Copy link is LAST in the DOM (Uli m3); from 768 CSS places it top right
 * of the details column, on the type word's row.
 *
 *  - 768 and up: no tile, directly on the room. Backdrop anchored right, 65% wide, full hero height, with the
 *    left scrim (solid to 40% of the hero at 1200+, 50% at 768) and the bottom scrim (last 160px). Poster
 *    280x420 (1200+) / 200x300 (768). Details column 720 / fills. Title display 64 / 48.
 *  - Below 768: the backdrop band (full bleed, min 220, bottom scrim) with the 96x144 poster beside the title
 *    (display 40), bottom aligned; then the hero body (status tile, synopsis 17px, Copy link). No sticky bar.
 *  - No backdrop: the room fill, no scrim. No poster: a quiet placeholder in the same slot (shelf fill,
 *    radius 8, one muted Film / Tv icon, no text: the H1 beside it already names the title; Dimas MF1).
 *  - Below 768 the backdrop sits in a frame taller than the strip and shifted up, so the 96px art strip shows
 *    the middle of the picture (about 25-65% of its height at 390), not the sky (Dimas SF1).
 *  - Facts line: year · runtime or seasons · TMDB score · genres, each part hidden when empty.
 *  - Synopsis: tagline (small) + overview; "No synopsis yet." when empty; the partial page puts
 *    `hub.title.partial` + Try again there instead.
 * Never blur, Ken Burns or parallax on the backdrop.
 */
import Image from 'next/image';
import { Film, Tv } from 'lucide-react';
import { translate, type Lang } from '@/lib/i18n';
import { posterUrl } from '@/lib/jellyfin';
import type { TitlePageData } from '@/lib/title-page-types';
import { tmdbImage } from '@/lib/utils';
import { CopyLink } from './copy-link';
import { TitleRetry } from './title-errors';
import { TitleStatus } from './title-status';

type Shown = Extract<TitlePageData, { kind: 'ok' | 'partial' }>;

function jellyfinBase(): string {
  return (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
}

function runtimeText(lang: Lang, min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? translate(lang, 'hub.title.runtime.hm', { h, m }) : translate(lang, 'hub.title.runtime.m', { m });
}

export function factsLine(lang: Lang, data: Shown): string {
  const d = data.details;
  const parts: string[] = [];
  if (d.year) parts.push(String(d.year));
  if (data.kind === 'ok') {
    const x = data.details;
    if (x.type === 'movie' && x.runtime) parts.push(runtimeText(lang, x.runtime));
    if (x.type === 'tv' && x.seasonsCount)
      parts.push(translate(lang, x.seasonsCount === 1 ? 'hub.title.seasonShort' : 'hub.title.seasonsShort', { n: x.seasonsCount }));
    if (x.score.tmdb) parts.push(translate(lang, 'hub.title.score', { n: x.score.tmdb.toFixed(1) }));
    if (x.genres.length) parts.push(x.genres.slice(0, 3).join(', '));
  }
  return parts.join(' · ');
}

function HeroPoster({ data }: { data: Shown }) {
  const d = data.details;
  const tmdb = tmdbImage(d.posterPath, 'w500');
  const jf = jellyfinBase();
  const sizes = '(min-width: 1200px) 280px, (min-width: 768px) 200px, 96px';
  if (tmdb) {
    return <Image src={tmdb} alt="" width={280} height={420} sizes={sizes} priority className="tp-hero-poster" data-tp-poster="" />;
  }
  if (d.jellyfinId && jf) {
    return (
      <Image src={posterUrl(d.jellyfinId, jf, 560)} alt="" width={280} height={420} sizes={sizes} unoptimized priority className="tp-hero-poster" data-tp-poster="" />
    );
  }
  return (
    <span className="tp-hero-poster tp-hero-poster--empty" aria-hidden="true">
      {d.type === 'tv' ? <Tv className="tp-hero-poster-icon" /> : <Film className="tp-hero-poster-icon" />}
    </span>
  );
}

export function TitleHero({ data, lang }: { data: Shown; lang: Lang }) {
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v);
  const d = data.details;
  const ok = data.kind === 'ok' ? data.details : null;
  const backdrop = ok ? tmdbImage(ok.backdropPath, 'w1280') : null;
  const facts = factsLine(lang, data);

  return (
    <section className={`tp-hero ${backdrop ? 'tp-hero--art' : 'tp-hero--plain'}`} aria-labelledby="tp-title">
      {backdrop && (
        <div className="tp-backdrop" aria-hidden="true">
          <div className="tp-backdrop-frame">
            <Image src={backdrop} alt="" fill priority sizes="(min-width: 768px) 65vw, 100vw" className="tp-backdrop-img" />
          </div>
          <span className="tp-scrim" />
        </div>
      )}
      <div className="tp-hero-art">
        <HeroPoster data={data} />
      </div>
      <div className="tp-head">
        <p className="tp-type">{t(d.type === 'tv' ? 'hub.type.tv' : 'hub.type.movie')}</p>
        <h1 id="tp-title" className="tp-title">
          {d.title}
        </h1>
        {facts && <p className="tp-facts">{facts}</p>}
      </div>
      <div className="tp-body">
        <TitleStatus
          details={{
            type: d.type,
            tmdbId: d.tmdbId,
            title: d.title,
            posterPath: d.posterPath,
            releaseDate: ok?.releaseDate ?? null,
            jsStatus: ok?.jsStatus ?? null,
            houseRuleBlocked: ok?.houseRuleBlocked ?? false,
          }}
        />
        {ok ? (
          <div className="tp-synopsis-wrap" aria-label={t('hub.title.synopsis.aria')} role="group">
            {ok.tagline && <p className="tp-tagline">{ok.tagline}</p>}
            <p className="tp-synopsis">{ok.overview || t('hub.title.synopsis.none')}</p>
          </div>
        ) : (
          <TitleRetry type={d.type} id={d.tmdbId} />
        )}
      </div>
      <div className="tp-copy">
        <CopyLink type={d.type} id={d.tmdbId} />
      </div>
    </section>
  );
}
