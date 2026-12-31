/**
 * Cinematic landing · the poster sections (landing-cinematic PLAN §3 M5; LC-10, LC-11, LC-07 final band).
 *
 *  - RequestShelf: "Missing a film? Ask for it." + the "Loved on Surflix" shelf (up to 12). The shelf bleeds off the
 *    right edge, scrolls with native snap, and is a labelled region. Desktop arrows (hover-capable pointers, >= 1024)
 *    hide at the ends and are pointer-only: every poster is a Tab stop and focus scrolls it into view.
 *  - ExploreBand: the approved pair, its relationship colour and label, the reason in `small`, both posters linking
 *    to their title pages; a gentle opposite parallax (±16 / ±24, view() timeline) and a line drawn once.
 *    No pair: text only.
 *  - FinalCta: `data-lp-final` (the float bar hides its Get access here), a strip of up to 8 posters at 24%,
 *    Get access (accent) and Sign in (text).
 * Posters: the Jellyfin Primary image (plain <img> with width/height, as on Home), over the poster's measured
 * colour, fading in once loaded. A missing image keeps the colour field.
 * Poster -> title page (>= 1024, motion allowed, supported): a same-document view transition that names the clicked
 * frame `tp-poster`; the title page's poster carries `data-tp-poster` + the same name (M6). The update callback
 * polls with setTimeout, never requestAnimationFrame: rendering is paused during the transition (PLAN §2.4 item 4).
 */
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import { posterUrl } from '@/lib/jellyfin';
import type { CinemaPair, CinemaPoster } from '@/lib/landing-cinema';
import './poster-sections.css';

type Style = React.CSSProperties & Record<`--${string}`, string | number>;
const label = (p: CinemaPoster) => (p.year != null ? `${p.title} (${p.year})` : p.title);

/** The poster image over its colour field; fades in once loaded, no fade when it was already cached. */
function PosterImg({ p, posterBase, width, eager }: { p: CinemaPoster; posterBase: string; width: number; eager?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'wait' | 'in' | 'cached' | 'error'>('wait');
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth > 0) setState('cached');
  }, []);
  if (!posterBase || !p.jellyfinId) return null;
  return (
    // Jellyfin images come from the media host, outside next/image's config (as on Home); width/height + the
    // frame's aspect-ratio reserve the box, so nothing shifts.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={posterUrl(p.jellyfinId, posterBase, width * 2)}
      width={width}
      height={Math.round(width * 1.5)}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className="lc-img"
      data-img={state}
      onLoad={() => setState((s) => (s === 'cached' ? s : 'in'))}
      onError={() => setState('error')}
    />
  );
}

/** How long the frozen landing may wait for the title page's poster before the transition is dropped (review S3). */
const VT_WAIT_MS = 500;

type ViewTransitionLike = { finished: Promise<void>; updateCallbackDone: Promise<void>; skipTransition: () => void };

/**
 * A poster link; on wide screens it flies into the title page's poster (same-document view transition).
 * Rendering is paused while the update callback runs, so the wait is capped at VT_WAIT_MS. When the title page
 * shows up without a `[data-tp-poster]` (its no-image branch), or the cap is hit, the transition is skipped: the
 * new page simply appears, with no morph and no further freeze.
 */
function PosterLink({ p, className, children }: { p: CinemaPoster; className: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLAnchorElement>(null);
  const onClick = (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => ViewTransitionLike };
    const wide = window.matchMedia('(min-width: 1024px)').matches;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = ref.current?.querySelector<HTMLElement>('.lc-frame');
    if (!doc.startViewTransition || !wide || reduce || !frame) return; // next/link navigates as usual
    e.preventDefault();
    frame.style.viewTransitionName = 'tp-poster';
    const target = new URL(p.href, location.href).pathname;
    let skip = false;
    const vt = doc.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          router.push(p.href);
          const t0 = performance.now();
          const tick = () => {
            if (document.querySelector('[data-tp-poster]')) return resolve();
            const arrived = location.pathname === target && document.querySelector('.tp-hero');
            if (arrived || performance.now() - t0 > VT_WAIT_MS) {
              skip = true; // no poster to morph into (or still loading): show the new state with no animation
              return resolve();
            }
            setTimeout(tick, 16);
          };
          tick();
        })
    );
    vt.updateCallbackDone.then(() => { if (skip) vt.skipTransition(); }, () => {});
    vt.finished.finally(() => frame.style.removeProperty('view-transition-name'));
  };
  return (
    <Link ref={ref} href={p.href} className={className} aria-label={label(p)} onClick={onClick}>
      {children}
    </Link>
  );
}

function Frame({ p, posterBase, width, eager }: { p: CinemaPoster; posterBase: string; width: number; eager?: boolean }) {
  return (
    <span className="lc-frame" style={{ '--field': p.color } as Style} data-tmdb={`${p.mediaType}:${p.tmdbId}`}>
      <PosterImg p={p} posterBase={posterBase} width={width} eager={eager} />
    </span>
  );
}

/* ── request text + the "Loved on Surflix" shelf ── */

export function RequestShelf({ shelf, posterBase }: { shelf: CinemaPoster[]; posterBase: string }) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const listRef = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });

  const update = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft >= max - 2 });
  }, []);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [update]);

  const page = (dir: 1 | -1) => {
    const el = listRef.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <section className="lc-sec lc-request" aria-labelledby="lc-req">
      <div className="lc-req-text" data-rv>
        <h2 id="lc-req" className="lc-h2">
          {t('hub.landing.req.h')}
        </h2>
        <p className="lc-body lc-req-body">{t('hub.landing.req.body')}</p>
        <p className="lc-small lc-req-rule">{t('hub.landing.req.rule')}</p>
        <button type="button" className="lc-textlink lc-req-signin" onClick={() => viewer?.openLogin()}>
          {t('hub.ql.signinRequest')}
        </button>
      </div>
      {shelf.length > 0 && (
        <div className="lc-shelf-wrap" data-rv>
          <h3 className="lc-shelf-label" id="lc-shelf-h">
            {t('hub.landing.shelf.label')}
          </h3>
          <div className="lc-shelf-frame" data-start={ends.start ? '' : undefined} data-end={ends.end ? '' : undefined}>
            <div ref={listRef} className="lc-shelf" role="region" aria-labelledby="lc-shelf-h">
              <ul className="lc-shelf-list" role="list">
              {shelf.map((p) => (
                <li key={`${p.mediaType}:${p.tmdbId}`}>
                  <PosterLink p={p} className="lc-tile">
                    <Frame p={p} posterBase={posterBase} width={176} />
                    <span className="lc-cap-title">{p.title}</span>
                  </PosterLink>
                </li>
              ))}
              </ul>
            </div>
            {/* pointer-only paging aids; keyboard users Tab through the posters */}
            <button type="button" className="lc-arrow lc-arrow--prev" aria-hidden="true" tabIndex={-1} onClick={() => page(-1)}>
              <ChevronLeft />
            </button>
            <button type="button" className="lc-arrow lc-arrow--next" aria-hidden="true" tabIndex={-1} onClick={() => page(1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ── the Explore band ── */

const REL_OUT: Record<string, string> = { homage: 'rel.homage.out', inspired: 'rel.inspired.out', visual: 'rel.visual.out', remake: 'rel.remake.out' };

export function ExploreBand({ pair, posterBase }: { pair: CinemaPair | null; posterBase: string }) {
  const { t, lang } = useLang();
  const rel = pair ? t(REL_OUT[pair.relationship] ?? 'rel.visual.out') : '';
  const reason = pair ? (lang === 'id' && pair.reasonId ? pair.reasonId : pair.reason) : '';
  return (
    <section className="lc-sec lc-explore" aria-labelledby="lc-exp" data-pair={pair ? '' : undefined}>
      <div className="lc-explore-in">
        {pair && (
          <div className="lc-pair" data-rel={pair.relationship} data-rv>
            <span className="lc-pair-label">
              <span className="lc-pair-dot" aria-hidden="true" />
              {rel}
            </span>
            <PosterLink p={pair.from} className="lc-tile lc-pair-back">
              <Frame p={pair.from} posterBase={posterBase} width={240} />
            </PosterLink>
            <PosterLink p={pair.to} className="lc-tile lc-pair-front">
              <Frame p={pair.to} posterBase={posterBase} width={200} />
            </PosterLink>
            <svg className="lc-pair-line" viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="1" x2="100" y2="1" pathLength={1} />
            </svg>
          </div>
        )}
        <div className="lc-explore-text" data-rv>
          <h2 id="lc-exp" className="lc-h2">
            {t('hub.landing.exp.h')}
          </h2>
          <p className="lc-body lc-exp-body">{t('hub.landing.exp.body')}</p>
          {pair && (
            <>
              <p className="lc-pair-meta">
                {label(pair.from)} · {rel} · {label(pair.to)}
              </p>
              {reason && <p className="lc-small lc-pair-reason">{reason}</p>}
            </>
          )}
          <Link href="/explore" className="lc-btn lc-btn--secondary lc-exp-cta">
            {t('hub.landing.exp.cta')}
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── the final CTA ── */

export function FinalCta({ strip, posterBase }: { strip: CinemaPoster[]; posterBase: string }) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  return (
    <section className="lc-sec lc-final" aria-labelledby="lc-cta" data-lp-final="">
      {strip.length > 0 && (
        <ul className="lc-strip" role="list" aria-hidden="true">
          {strip.map((p) => (
            <li key={`${p.mediaType}:${p.tmdbId}`}>
              <Frame p={p} posterBase={posterBase} width={160} />
            </li>
          ))}
        </ul>
      )}
      <div className="lc-final-in" data-rv>
        <h2 id="lc-cta" className="lc-h2">
          {t('hub.landing.cta.h')}
        </h2>
        <p className="lc-lead lc-final-body">{t('hub.landing.cta.body')}</p>
        <div className="lc-ctas">
          <GetAccessButton className="lc-btn lc-btn--primary" />
          <button type="button" className="lc-btn lc-btn--text" onClick={() => viewer?.openLogin()}>
            {t('hub.nav.signIn')}
          </button>
        </div>
      </div>
    </section>
  );
}
