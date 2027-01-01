/**
 * Cinematic landing · hero (landing-cinematic PLAN §3 M3; frames LC-01 to LC-04, LC-13, LC-14; INDEX v1.3 §1-2;
 * rotation: .geeky/design/HERO-CAROUSEL-DIRECTION.md §1 with the owner's changes in
 * .planning/briefs/marfy-hero-carousel.md).
 *
 *  - Height: `--hero-h` (hero.css), also the parallax scroll range.
 *  - Backdrops: TMDB `original` through next/image (quality 70, sizes 100vw; the optimizer picks the width per
 *    device). Slide 1 is `priority` (preload + fetchpriority high) over the title's dominant-colour field. It is
 *    never hidden before hydration (A1 F4: hiding it tied the LCP to the JS, 4.1s cold on a 4x CPU): an image that
 *    decodes first simply appears; one still loading when the page hydrates fades in once decoded; a cached one shows
 *    at once. A failed image leaves the colour field (the LC-04 look).
 *  - Rotation (2+ slides): one stage, changing art. Only the backdrop and its credit change; the text never moves.
 *    7 s per slide from the end of the previous crossfade, a 1200 ms crossfade with a one-shot settle. Slides 2-3 are
 *    mounted after window `load`, in idle time, at fetchpriority low; a slide only becomes current once decoded.
 *    Save-Data or 2g: no preload, no rotation (slide 1 as a still, no controls). It loops while in view and pauses on
 *    mouse hover, keyboard focus inside the hero, < 50% in view, a hidden tab, or the pause button (the only thing
 *    that stops it). Bars, prev/next (hover devices), ArrowLeft/ArrowRight in the controls and a horizontal swipe
 *    change the slide and restart the 7 s; clicking the backdrop does nothing. Reduced motion: no auto-advance, no
 *    pause button, manual changes swap instantly.
 *  - Scrim: the heaviest measured step of the slides per width (`data-step-d` >=1280, `-t` 768-1279, `-p` <768),
 *    fixed for all slides so contrast holds mid-crossfade.
 *  - Text: H1 + sub (hub.landing.hero.h1 / .sub; hub.home3.h1 stays for the other pages), Open catalog (accent),
 *    Sign in (secondary), and "Have an invitation? Get access" (opens the Get access dialog). Load sequence (MOTION §6) in CSS, so it never waits for hydration or the image.
 *  - Credit "On Surflix · Title (year)" -> /title/{type}/{id}, one per slide, stacked and crossfaded: bottom-right
 *    from 768 with the controls to its right; on phones under the invite line (A1 F1), controls on the invite row.
 *  - No slide (no pool title in the library, or the DB is down): the plain room (LC-03), text only.
 * The root carries `data-lp-hero`: the float bar's Get access CTA appears once it has left the view.
 */
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import { tmdbImage } from '@/lib/utils';
import type { CinemaHero, ScrimStep } from '@/lib/landing-cinema';
import './hero.css';

type Style = React.CSSProperties & Record<`--${string}`, string | number>;

/** ms each slide stays (matches --hero-dwell in globals.css) */
const DWELL = 7000;
/** crossfade + settle (matches --dur-hero-swap) */
const SWAP = 1200;
/** the text load sequence (MOTION §6) ends by then; the clock starts after it */
const LOAD_SEQ = 600;
/** px of horizontal travel that counts as a swipe */
const SWIPE = 40;
const QUALITY = 70;

const RANK: Record<ScrimStep, number> = { S0: 0, S1: 1, S2: 2 };
function heaviest(slides: CinemaHero[], k: 'd' | 't' | 'p'): ScrimStep | undefined {
  if (!slides.length) return undefined;
  return slides.reduce<ScrimStep>((a, s) => (RANK[s.steps[k]] > RANK[a] ? s.steps[k] : a), 'S0');
}

/** Resolves true once the image is loaded and decoded, false if it failed. */
function whenDecoded(img: HTMLImageElement): Promise<boolean> {
  const dec = () => img.decode().then(() => true, () => true);
  if (img.complete) return img.naturalWidth > 0 ? dec() : Promise.resolve(false);
  return new Promise((res) => {
    img.addEventListener('load', () => dec().then(res), { once: true });
    img.addEventListener('error', () => res(false), { once: true });
  });
}

type SlideState = 'on' | 'under' | 'off';

/**
 * next/image over its parent's colour field. Server render = 'ssr' (visible: paints as soon as it decodes, before
 * any JS). At hydration: already decoded -> 'cached' (no fade); still loading -> 'wait' (hidden), then 'in' fades it.
 * Only slide 1 uses that state; slides 2-3 are mounted hidden and shown by `slide` once decoded.
 */
function Backdrop({
  src,
  first,
  slide,
  fade,
  imgRef,
}: {
  src: string;
  first: boolean;
  slide?: SlideState;
  fade?: boolean;
  imgRef: (el: HTMLImageElement | null) => void;
}) {
  const ref = useRef<HTMLImageElement | null>(null);
  const [state, setState] = useState<'ssr' | 'wait' | 'in' | 'cached' | 'error'>('ssr');
  useEffect(() => {
    if (!first) return;
    const img = ref.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) setState('cached');
    else setState((s) => (s === 'ssr' ? 'wait' : s));
  }, [first]);
  const setRef = (el: HTMLImageElement | null) => {
    ref.current = el;
    imgRef(el);
  };
  return (
    <Image
      ref={setRef}
      src={src}
      alt=""
      width={1920}
      height={1080}
      quality={QUALITY}
      sizes="100vw"
      className="lc-hero-img"
      {...(first ? { priority: true, fetchPriority: 'high' as const } : { loading: 'eager' as const, fetchPriority: 'low' as const })}
      data-img={first ? state : undefined}
      data-slide={slide}
      data-fade={fade ? '' : undefined}
      onLoad={first ? () => setState((s) => (s === 'cached' ? s : 'in')) : undefined}
      onError={first ? () => setState('error') : undefined}
    />
  );
}

export function CinemaHeroSection({ slides }: { slides: CinemaHero[] }) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const n = slides.length;
  const hero = slides[0] ?? null;

  const label = (h: CinemaHero) => (h.year != null ? `${h.title} (${h.year})` : h.title);
  const credit = (h: CinemaHero) =>
    h.year != null
      ? t('hub.landing.hero.credit', { title: h.title, year: h.year })
      : t('hub.landing.hero.credit', { title: h.title, year: '' }).replace(/\s*\(\)\s*$/, '');

  // ── rotation state ──
  const [mode, setMode] = useState<'still' | 'rotate'>('still'); // decided on the client (connection, slide count)
  const [reduced, setReduced] = useState(false);
  const [armed, setArmed] = useState(false); // slides 2-3 mounted (preloading)
  const [cur, setCur] = useState(0);
  const [under, setUnder] = useState<number | null>(null);
  const [fading, setFading] = useState(false);
  const [started, setStarted] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [auto, setAuto] = useState({ hover: false, focus: false, off: false, hidden: false });
  const [run, setRun] = useState(0); // progress-fill generation
  const [live, setLive] = useState('');

  const sectionRef = useRef<HTMLElement>(null);
  const imgs = useRef<(HTMLImageElement | null)[]>([]);
  const broken = useRef(new Set<number>());
  const remaining = useRef(DWELL);
  const busy = useRef(false);
  const paused = userPaused || auto.hover || auto.focus || auto.off || auto.hidden;
  const live$ = useRef({ cur, paused, reduced, armed });
  useEffect(() => {
    live$.current = { cur, paused, reduced, armed };
  });

  const setFlag = useCallback((k: keyof typeof auto, v: boolean) => {
    setAuto((a) => (a[k] === v ? a : { ...a, [k]: v }));
  }, []);

  // mode: 2+ slides and no Save-Data / 2g; follow the reduced-motion setting live
  useEffect(() => {
    if (n < 2) return;
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return;
    setMode('rotate');
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [n]);

  // preload slides 2-3: after window load, in idle time
  useEffect(() => {
    if (mode !== 'rotate') return;
    let idle: number | undefined;
    let tm: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(() => setArmed(true), { timeout: 2000 });
      else tm = setTimeout(() => setArmed(true), 200);
    };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
    return () => {
      window.removeEventListener('load', go);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (tm) clearTimeout(tm);
    };
  }, [mode]);

  // the clock starts once slide 1 is decoded and the load sequence has ended
  useEffect(() => {
    if (mode !== 'rotate' || reduced || started) return;
    let dead = false;
    const t0 = performance.now();
    const img = imgs.current[0];
    (img ? whenDecoded(img) : Promise.resolve(false)).then((ok) => {
      if (!ok) broken.current.add(0);
      const wait = Math.max(0, LOAD_SEQ - (performance.now() - t0));
      setTimeout(() => !dead && setStarted(true), wait);
    });
    return () => {
      dead = true;
    };
  }, [mode, reduced, started]);

  const nextIdx = useCallback(
    (from: number, dir: 1 | -1) => {
      for (let i = 1; i <= n; i++) {
        const j = (((from + dir * i) % n) + n) % n;
        if (!broken.current.has(j) || j === from) return j;
      }
      return from;
    },
    [n],
  );

  /** Waits for slide i's <img> to be mounted (arms the preload if a manual change came first). */
  const imgFor = useCallback((i: number) => {
    if (!live$.current.armed) setArmed(true);
    return new Promise<HTMLImageElement | null>((res) => {
      let tries = 0;
      const look = () => {
        const el = imgs.current[i];
        if (el || tries++ > 120) res(el ?? null);
        else requestAnimationFrame(look);
      };
      look();
    });
  }, []);

  const goTo = useCallback(
    async (target: number, manual: boolean): Promise<void> => {
      if (busy.current || target === live$.current.cur) return;
      busy.current = true;
      const img = await imgFor(target);
      const ok = img ? await whenDecoded(img) : false;
      if (!ok) {
        broken.current.add(target);
        busy.current = false;
        if (!manual) {
          remaining.current = 0; // try the next one on the next tick
          setRun((r) => r + 1);
        }
        return;
      }
      // the visitor started reading (hover/focus/scroll) while we decoded: do not move it under them
      if (!manual && live$.current.paused) {
        busy.current = false;
        remaining.current = 0;
        return;
      }
      if (manual) setLive(t('hub.landing.hero.now', { title: label(slides[target]) }));
      const from = live$.current.cur;
      if (live$.current.reduced) {
        setCur(target);
        setUnder(null);
        remaining.current = DWELL;
        setRun((r) => r + 1);
        busy.current = false;
        return;
      }
      setUnder(from);
      setCur(target);
      setFading(true);
      setTimeout(() => {
        setUnder(null);
        setFading(false);
        remaining.current = DWELL;
        setRun((r) => r + 1);
        busy.current = false;
      }, SWAP);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [imgFor, slides, t],
  );

  const step = useCallback((dir: 1 | -1, manual: boolean) => goTo(nextIdx(live$.current.cur, dir), manual), [goTo, nextIdx]);

  // the timer: runs only while nothing pauses it; keeps the remaining time across pauses
  const running = mode === 'rotate' && !reduced && started && !paused && !fading;
  useEffect(() => {
    if (!running) return;
    const t0 = performance.now();
    const id = setTimeout(() => {
      remaining.current = DWELL;
      void step(1, false);
    }, remaining.current);
    return () => {
      clearTimeout(id);
      remaining.current = Math.max(0, remaining.current - (performance.now() - t0));
    };
  }, [running, run, step]);

  // auto-pause: < 50% in view, hidden tab
  useEffect(() => {
    const el = sectionRef.current;
    if (mode !== 'rotate' || !el) return;
    const io = new IntersectionObserver(([e]) => setFlag('off', e.intersectionRatio < 0.5), { threshold: [0, 0.5, 1] });
    io.observe(el);
    const vis = () => setFlag('hidden', document.visibilityState === 'hidden');
    vis();
    document.addEventListener('visibilitychange', vis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', vis);
    };
  }, [mode, setFlag]);

  // swipe: horizontal intent only; passive listeners, so vertical scroll is never held up
  useEffect(() => {
    const el = sectionRef.current;
    if (mode !== 'rotate' || !el) return;
    let sx = 0;
    let sy = 0;
    let on = false;
    const start = (e: TouchEvent) => {
      on = e.touches.length === 1;
      if (on) {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
      }
    };
    const end = (e: TouchEvent) => {
      if (!on) return;
      on = false;
      const p = e.changedTouches[0];
      const dx = p.clientX - sx;
      const dy = p.clientY - sy;
      if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy)) void step(dx < 0 ? 1 : -1, true);
    };
    const cancel = () => {
      on = false;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', cancel);
    };
  }, [mode, step]);

  const rotate = mode === 'rotate';
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      void step(e.key === 'ArrowLeft' ? -1 : 1, true);
    }
  };

  const style: Style | undefined = hero ? { '--hero-field': slides[cur]?.color ?? hero.color } : undefined;
  const signIn = () => viewer?.openLogin();

  const slideOf = (i: number): SlideState | undefined => (!rotate ? undefined : i === cur ? 'on' : i === under ? 'under' : 'off');
  const fillState = (i: number) =>
    i !== cur ? undefined : reduced ? 'full' : fading || !started ? 'wait' : paused ? 'paused' : 'go';

  const credits = (where: 'wide' | 'phone') => (
    <div className="lc-credits">
      {slides.map((h, i) => {
        const on = i === cur;
        return (
          <Link
            key={h.tmdbId}
            href={h.href}
            className={`lc-credit lc-credit--${where}`}
            data-on={on ? '' : undefined}
            aria-hidden={on ? undefined : true}
            tabIndex={on ? undefined : -1}
          >
            {credit(h)}
          </Link>
        );
      })}
    </div>
  );

  // prev/next: hover devices only, faded in on hero hover/focus; at the rail's left end so their reserved space
  // never opens a hole between the credit, pause and the bars
  const arrows = rotate && (
    <div className="lc-car-ctl lc-car-arrows" onKeyDown={onKey}>
      <button type="button" className="lc-car-btn lc-car-arrow" aria-label={t('hub.landing.hero.prev')} onClick={() => void step(-1, true)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button type="button" className="lc-car-btn lc-car-arrow" aria-label={t('hub.landing.hero.next')} onClick={() => void step(1, true)}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );

  const controls = (where: 'wide' | 'phone') =>
    rotate && (
      <div className={`lc-car-ctl lc-car-ctl--${where}`} onKeyDown={onKey}>
        {!reduced && (
          <button
            type="button"
            className="lc-car-btn"
            aria-label={userPaused ? t('hub.landing.hero.play') : t('hub.landing.hero.pause')}
            title={userPaused ? t('hub.landing.hero.play') : t('hub.landing.hero.pause')}
            onClick={() => setUserPaused((p) => !p)}
          >
            {userPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
          </button>
        )}
        {slides.map((h, i) => (
          <button
            key={h.tmdbId}
            type="button"
            className="lc-car-bar"
            aria-label={t('hub.landing.hero.slide', { n: i + 1, m: n, title: label(h) })}
            aria-current={i === cur ? 'true' : undefined}
            onClick={() => void goTo(i, true)}
          >
            <span className="lc-bar-track">
              <span key={`${i}-${run}`} className="lc-bar-fill" data-run={fillState(i)} />
            </span>
          </button>
        ))}
      </div>
    );

  const region = rotate
    ? { role: 'region', 'aria-roledescription': t('hub.landing.hero.carouselRole'), 'aria-label': t('hub.landing.hero.carousel') }
    : {};

  return (
    <section
      ref={sectionRef}
      className="lc-hero"
      data-lp-hero=""
      data-plain={hero ? undefined : ''}
      data-step-d={heaviest(slides, 'd')}
      data-step-t={heaviest(slides, 't')}
      data-step-p={heaviest(slides, 'p')}
      data-rotate={rotate ? '' : undefined}
      style={style}
      aria-labelledby="lc-h1"
      onPointerEnter={(e) => e.pointerType !== 'touch' && setFlag('hover', true)}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setFlag('hover', false)}
      onFocus={(e) => setFlag('focus', (e.target as Element).matches(':focus-visible'))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFlag('focus', false);
      }}
    >
      {hero && (
        <div className="lc-hero-media" aria-hidden="true">
          {slides.map((h, i) =>
            i === 0 || (rotate && armed) ? (
              <Backdrop
                key={h.tmdbId}
                src={tmdbImage(h.backdropPath, 'original')!}
                first={i === 0}
                slide={slideOf(i)}
                fade={fading && i === cur}
                imgRef={(el) => {
                  imgs.current[i] = el;
                }}
              />
            ) : null,
          )}
        </div>
      )}
      <div className="lc-scrim" aria-hidden="true" />
      <div className="lc-hero-copy">
        <div className="lc-hero-inner">
          <h1 id="lc-h1" className="lc-display lc-load" style={{ '--i': 0 } as Style}>
            {t('hub.landing.hero.h1')}
          </h1>
          <p className="lc-lead lc-hero-sub lc-load" style={{ '--i': 1 } as Style}>
            {t('hub.landing.hero.sub')}
          </p>
          <div className="lc-load" style={{ '--i': 2 } as Style}>
            <div className="lc-ctas">
              <Link href="/catalog" className="lc-btn lc-btn--primary">
                {t('hub.home3.cta.catalog')}
              </Link>
              <button type="button" className="lc-btn lc-btn--secondary" onClick={signIn}>
                {t('hub.nav.signIn')}
              </button>
            </div>
            {/* one control, the whole line (LC-01 pin 4): "Have an invitation?" + "Get access" side by side */}
            <GetAccessButton className="lc-invite">
              {t('hub.landing.hero.invite')} {t('access.link')}
            </GetAccessButton>
            {hero && (
              <div className="lc-rail lc-rail--phone" {...region}>
                {credits('phone')}
                {controls('phone')}
              </div>
            )}
          </div>
        </div>
      </div>
      {hero && (
        <div className="lc-rail lc-rail--wide" {...region}>
          {arrows}
          {credits('wide')}
          {controls('wide')}
        </div>
      )}
      {rotate && (
        <span className="sr-only" aria-live="polite">
          {live}
        </span>
      )}
    </section>
  );
}
