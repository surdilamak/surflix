/**
 * Landing v2 (IA stage 2, Figma 73:3481 at 1440 / 73:3633 at 390): the signed-out front door.
 *
 * hero (text + a 3×2 poster board) · three door tiles (Watch, Browse, Explore window) · number
 * tiles · Get access band · one-line footer. Short on purpose (review 2, "Keep"): the big numbers
 * live here and nowhere else, and the door tiles carry no accent.
 *
 * Server component: posters and counts are in the first HTML. The viewer-dependent bits (hero
 * buttons, band, the Watch door link) are client islands in landing-v2-client.tsx.
 * Styles: landing-v2.css (lp2-*), inside .lp-root (tokens from landing.css).
 * Mounted by page.tsx only under navV2(); the v1 landing stays as it was.
 */
import type { LandingFilm, LandingV2Data } from '@/lib/landing-data';
import { ADMIN_EMAIL } from '@/components/connections/get-access';
import { LpBand, LpHeroDoor, LpWatchLink } from './landing-v2-client';
import './landing-v2.css';

type T = (key: string, vars?: Record<string, string | number>) => string;

const REL_KEY: Record<string, string> = {
  homage: 'lp.rel.homage',
  inspired: 'lp.rel.inspired',
  visual: 'lp.rel.visual',
  remake: 'lp.rel.remake',
};

function Poster({ f, src, eager, decorative, t }: { f: LandingFilm; src: string; eager?: boolean; decorative?: boolean; t: T }) {
  return (
    <span className="lp2-poster" aria-hidden={decorative || undefined}>
      {src ? (
        // Jellyfin images are served from the media host; next/image is not configured for it on the
        // landing (the v1 landing uses plain <img> for the same reason). width/height + CSS aspect-ratio
        // reserve the box, so there is no layout shift; the URL already asks Jellyfin for a small size.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={300} height={450} alt={decorative ? '' : t('lp.poster', { title: f.title })} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <span className="lp2-poster-missing">{f.title}</span>
      )}
    </span>
  );
}

export function LandingV2({
  data,
  t,
  lang,
  poster,
  watchHome,
  hubHref,
}: {
  data: LandingV2Data;
  t: T;
  lang: 'en' | 'id';
  poster: (f: LandingFilm, w?: number) => string;
  watchHome: string;
  hubHref: (p?: string) => string;
}) {
  const { stats, hero, watch, browse, pair } = data;
  const fmt = (n: number) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');

  const numbers: Array<{ n: string; label: string }> = [
    { n: fmt(stats.movies), label: t('lp.stats.films') },
    { n: fmt(stats.series), label: t('lp.stats.series') },
    // no fake number: when the connection count failed, the tile is left out
    ...(stats.mapped != null ? [{ n: fmt(stats.mapped), label: t('lp.stats.mapped') }] : []),
  ];

  return (
    <div className="lp2">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section id="top" className="lp2-wrap lp2-hero" aria-labelledby="lp2-h1">
        <div className="lp2-hero-copy">
          <h1 id="lp2-h1" className="lp2-h1">{t('lp.h1')}</h1>
          <p className="lp2-lead">{t('lp2.lead')}</p>
          <LpHeroDoor watchHref={watchHome} browseHref={hubHref('/browse')} />
        </div>
        {hero.length >= 3 && (
          <ul className="lp2-board" aria-label={t('lp2.board')}>
            {hero.slice(0, 6).map((f, i) => (
              <li key={`${f.mediaType}${f.tmdbId}`}>
                <Poster f={f} src={poster(f, 400)} eager={i < 6} t={t} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Three doors ──────────────────────────────────────────────────── */}
      <section className="lp2-wrap lp2-section" aria-labelledby="lp2-doors-h">
        <h2 id="lp2-doors-h" className="lp2-h2">{t('lp2.doors.h')}</h2>
        <p className="lp2-sub">
          {t('lp2.doors.sub')} <span className="lp2-wide-only">{t('lp2.doors.sub2')}</span>
        </p>
        <ul className="lp2-doors">
          <li className="lp2-doorcard">
            <div className="lp2-door-art lp2-door-art--row" aria-hidden="true">
              {watch.slice(0, 4).map((f) => (
                <Poster key={`${f.mediaType}${f.tmdbId}`} f={f} src={poster(f, 240)} decorative t={t} />
              ))}
            </div>
            <h3 className="lp2-h3">
              <LpWatchLink href={watchHome}>{t('lp2.watch.h')}</LpWatchLink>
            </h3>
            <p className="lp2-body lp2-muted">{t('lp2.watch.text')}</p>
          </li>
          <li className="lp2-doorcard">
            <div className="lp2-door-art lp2-door-art--row" aria-hidden="true">
              {browse.slice(0, 4).map((f) => (
                <Poster key={`${f.mediaType}${f.tmdbId}`} f={f} src={poster(f, 240)} decorative t={t} />
              ))}
            </div>
            <h3 className="lp2-h3">
              <a className="lp2-stretch" href={hubHref('/browse')}>{t('lp2.browse.h')}</a>
            </h3>
            <p className="lp2-body lp2-muted">{t('lp2.browse.text')}</p>
          </li>
          <li className="lp2-doorcard">
            {pair && (
              <figure className="lp2-door-art lp2-window">
                <Poster f={pair.from} src={poster(pair.from, 240)} decorative t={t} />
                <figcaption className="lp2-window-rel" data-rel={pair.relationship}>
                  <span className="lp2-window-line" aria-hidden="true" />
                  <span className="lp2-window-word">
                    <span className="lp2-dot" aria-hidden="true" />
                    {t(REL_KEY[pair.relationship] ?? 'lp.rel.visual')}
                  </span>
                  <span className="lp2-sr">
                    {pair.relationship === 'visual' ? t('lp2.explore.pair', { from: pair.from.title, to: pair.to.title }) : `${pair.from.title} → ${pair.to.title}`}
                  </span>
                </figcaption>
                <Poster f={pair.to} src={poster(pair.to, 240)} decorative t={t} />
              </figure>
            )}
            <h3 className="lp2-h3">
              <a className="lp2-stretch" href={hubHref('/explore')}>{t('lp2.explore.h')}</a>
            </h3>
            <p className="lp2-body lp2-muted">{t('lp2.explore.text')}</p>
          </li>
        </ul>
      </section>

      {/* ── Numbers (live) ───────────────────────────────────────────────── */}
      <section className="lp2-wrap lp2-section" aria-label={t('lp2.numbers')}>
        <ul className="lp2-numbers">
          {numbers.map((x) => (
            <li key={x.label} className="lp2-num">
              <span className="lp2-fig">{x.n}</span>
              <span className="lp2-small lp2-muted">{x.label}</span>
            </li>
          ))}
          <li className="lp2-num lp2-num--text">
            <span className="lp2-num-h">{t('lp2.noAds')}</span>
            <span className="lp2-small lp2-muted lp2-wide-only">{t('lp2.noAdsSub')}</span>
          </li>
        </ul>
      </section>

      {/* ── Get access band (signed out only) ────────────────────────────── */}
      <LpBand />

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="lp2-wrap lp2-foot">
        <p>{t('lp2.foot')}</p>
        <nav aria-label={t('lp.foot.label')}>
          <a href="/terms">{t('lp2.terms')}</a>
          <a href="/privacy">{t('lp2.privacy')}</a>
          <a href={`mailto:${ADMIN_EMAIL}`}>{ADMIN_EMAIL}</a>
        </nav>
      </footer>
    </div>
  );
}
