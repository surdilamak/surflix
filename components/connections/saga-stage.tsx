/**
 * Watch order — one saga's stage: a left-to-right path that can be dragged, pinched, and zoomed,
 * using the same stage frame as a single film's 3D map (.ref-stage + .ref-panel), so that
 * Watch order feels like one portal with the map and the Galaxy.
 *
 * Two orders: story and release. The button only appears if the two actually differ.
 * Extra paths (series, spin-offs) branch off their parent title.
 *
 * `v2` (IA stage 2 round 2, Figma 107:3983 / 107:4157): same camera and gestures, new skin. Lane
 * labels sit in a fixed left gutter (above each lane on phones) and follow the camera vertically
 * only; thin fork connectors replace the rail-and-dot axis; titles are one line; the selected title
 * is outlined in accent; the panel is the dark "Selected" panel whose one accent is Watch ↗ (or
 * Request it for a title not on Surflix); the first view centres the selected title. The camera
 * maths gains a left inset for the gutter (0 in v1, so v1 is unchanged).
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl, watchUrl } from '@/lib/jellyfin';
import { useLang } from './lang-provider';
import { LensSwitch } from './lens-switch';
import { useViewer } from './viewer-provider';
import { WatchLaterButton } from './watch-later-button';
import { WatchButton } from './watch-link';
import type { SagaFull, SagaEntry } from '@/lib/connections';
import { ExploreLens } from './v2/explore-lens';
import { useMainBtn, usePageAccent } from './v2/accent';
import { PageHeader } from '@/components/guest/page-header';
import { useOneDomain } from '@/components/one-domain-context';

type Mode = 'story' | 'release';

// path geometry in "world px" (before zoom)
const COL = 128;
const CW = 104;
const PH = 156;
const RAIL = PH + 20;
const LANE_H = PH + 20 + 14 + 86;
const PAD = 72;
const TOP = 40; // room for the "Start here" label above the path

/** Geometry per skin. v1 = the constants above; v2 = frame 107:3983 (92×138 posters, 112 apart). */
interface Geo { col: number; cw: number; ph: number; rail: number; laneH: number; padL: number; padR: number; top: number; label: number; maxCol: number }
const GEO_V1: Geo = { col: COL, cw: CW, ph: PH, rail: RAIL, laneH: LANE_H, padL: PAD, padR: PAD, top: TOP, label: 0, maxCol: 300 };
const GEO_V2: Geo = { col: 112, cw: 92, ph: 138, rail: 69, laneH: 138 + 10 + 40 + 24, padL: 24, padR: 40, top: 24, label: 0, maxCol: 132 };
// phones: each lane label sits above its lane, so the lane gets 28px more
const GEO_V2_PHONE: Geo = { ...GEO_V2, laneH: GEO_V2.laneH + 28, label: 28, padL: 16, top: 8 };
/** v2 desktop: width of the fixed lane-label gutter on the left of the stage */
const GUTTER = 136;
const MIN_K = 0.2;
const MAX_K = 2.4;

// main path is white, extra paths use the portal's relation colors
const LANE_COLORS = ['#ffffff', 'var(--rel-inspired)', 'var(--rel-remake)', 'var(--rel-homage)', 'var(--rel-director)'];

export function SagaStage({
  saga,
  film,
  jellyfinUrl,
  serverId,
  v2 = false,
}: {
  saga: SagaFull;
  /** IA stage 2 round 2 skin (see the header) */
  v2?: boolean;
  /** "movie:123" — the title targeted from the connection map or search */
  film?: string;
  jellyfinUrl: string;
  serverId?: string;
}) {
  const { t, lang } = useLang();
  const one = useOneDomain();
  const accent = usePageAccent();
  // ONE_DOMAIN (round 2, C2.4/C2.7): the panel's main action is the shared .btn; orange only signed in (Watch /
  // Request commit), a secondary status signed out
  const mainBtn = useMainBtn();
  const mainCls = one ? `btn btn--lg ${accent ? 'btn--primary' : 'btn--secondary'}` : mainBtn;
  const { portalPath, hubHref } = usePortal();
  const viewer = useViewer();

  // opens in the order the saga's tip recommends (sagas.txt `@order`), so the toggle and "Start here" agree with it
  const [mode, setMode] = useState<Mode>(saga.defaultOrder);
  const [picked, setPicked] = useState<string | null>(null);
  // v2 on phones: labels above lanes instead of a gutter
  const [phone, setPhone] = useState(false);
  // v2: the first placement waits until the phone/desktop geometry is known
  const [phoneKnown, setPhoneKnown] = useState(!v2);
  useEffect(() => {
    if (!v2) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => {
      setPhone(mq.matches);
      setPhoneKnown(true);
    };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [v2]);
  const geo = v2 ? (phone ? GEO_V2_PHONE : GEO_V2) : GEO_V1;
  // spacing between titles widens when the saga is short, so the path fills the stage (measured after mount)
  const [col, setCol] = useState(geo.col);
  const labelsRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);

  const loc = lang === 'id' ? 'id' : 'en';
  const index = useCallback((e: SagaEntry) => (mode === 'story' ? e.story : e.rel), [mode]);
  const ordered = useMemo(() => [...saga.entries].sort((a, b) => index(a) - index(b)), [saga.entries, index]);

  const laneOf = useCallback((id: string) => Math.max(0, saga.lanes.findIndex((l) => l.id === id)), [saga.lanes]);
  const world = useMemo(
    () => ({ w: geo.padL + geo.padR + (saga.entries.length - 1) * col + geo.cw, h: geo.top + saga.lanes.length * geo.laneH }),
    [saga.entries.length, saga.lanes.length, col, geo]
  );
  const cardX = useCallback((e: SagaEntry) => geo.padL + index(e) * col, [index, col, geo]);
  // v2 phones: the card sits under its lane label
  const cardY = useCallback((e: SagaEntry) => geo.top + laneOf(e.lane) * geo.laneH + geo.label, [laneOf, geo]);

  // title targeted from outside (film map / search)
  const wanted = film ? saga.entries.find((e) => e.tmdbId && `${e.mediaType}:${e.tmdbId}` === film) : undefined;
  const start = ordered.find((e) => e.lane === saga.lanes[0]?.id) ?? ordered[0];
  // first title on the main path that is on Surflix and not yet watched by the signed-in viewer
  const upNext =
    viewer.status === 'in'
      ? ordered.find((e) => e.lane === saga.lanes[0]?.id && e.jellyfinId && !viewer.isWatched(e.mediaType, e.tmdbId))
      : undefined;
  const selected = ordered.find((e) => e.key === picked) ?? wanted ?? start;

  // ── camera: all motion goes through refs + rAF, no React re-render every frame
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const tween = useRef<{ t0: number; from: typeof cam.current; to: typeof cam.current } | null>(null);
  const raf = useRef(0);
  const [zoomPct, setZoomPct] = useState(100);

  const apply = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${cam.current.x}px, ${cam.current.y}px, 0) scale(${cam.current.k})`;
    // zoomed far out: captions turn to mush, keep only posters and dots
    el.dataset.far = cam.current.k < 0.55 ? '' : 'no';
    // v2: lane labels stay put horizontally and follow the camera vertically (font size never scales)
    const lab = labelsRef.current;
    if (lab) {
      lab.style.transform = `translate3d(0, ${cam.current.y}px, 0)`;
      lab.style.setProperty('--k', String(cam.current.k));
    }
  }, []);

  /**
   * Width of the footprint of the panel floating on the right of the stage. Zero on phones, because there
   * the panel is static below the stage. Used so a card is never centered in a
   * spot buried under the panel.
   */
  const insetOf = useCallback(() => {
    const el = panelRef.current;
    if (!el || getComputedStyle(el).position !== 'absolute') return 0;
    return el.offsetWidth + 40;
  }, []);

  /** v2 desktop: the fixed lane-label gutter on the left. Always 0 in v1 and on phones. */
  const leftOf = useCallback(() => (v2 && !phone && saga.lanes.length > 0 ? GUTTER : 0), [v2, phone, saga.lanes.length]);

  /**
   * Height of the stage that the path may use. When the panel sits below the stage (phones), the zoom
   * controls float over the bottom of the stage; that strip is kept free so they never cover a card or
   * its caption (UX-18). With the floating panel (desktop) the stage is tall enough and nothing changes.
   */
  const usableH = useCallback(() => {
    const view = viewRef.current;
    if (!view) return 0;
    if (insetOf() > 0) return view.clientHeight;
    const zoom = zoomRef.current;
    const gutter = zoom ? view.clientHeight - zoom.offsetTop + 8 : 0;
    return Math.max(0, view.clientHeight - gutter);
  }, [insetOf]);

  const clamp = useCallback((c: { x: number; y: number; k: number }) => {
    const view = viewRef.current;
    if (!view) return c;
    const L = leftOf();
    const vw = view.clientWidth - insetOf() - L;
    const vh = usableH();
    const w = world.w * c.k;
    const h = world.h * c.k;
    c.x = w <= vw ? L + (vw - w) / 2 : Math.min(L, Math.max(L + vw - w, c.x));
    c.y = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, c.y));
    return c;
  }, [world, insetOf, usableH, leftOf]);

  const fitK = useCallback(() => {
    const view = viewRef.current;
    if (!view) return 1;
    return Math.max(MIN_K, Math.min(1, (view.clientWidth - insetOf() - leftOf()) / world.w, usableH() / world.h));
  }, [world, insetOf, usableH, leftOf]);

  const settle = useCallback(() => {
    setZoomPct(Math.round(cam.current.k * 100));
  }, []);

  const glide = useCallback(
    (to: { x: number; y: number; k: number }) => {
      clamp(to);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cam.current = to;
        apply();
        settle();
        return;
      }
      tween.current = { t0: performance.now(), from: { ...cam.current }, to };
      cancelAnimationFrame(raf.current);
      const step = () => {
        const tw = tween.current;
        if (!tw) return;
        const p = Math.min(1, (performance.now() - tw.t0) / 620);
        const e = 1 - Math.pow(1 - p, 3);
        cam.current = {
          x: tw.from.x + (tw.to.x - tw.from.x) * e,
          y: tw.from.y + (tw.to.y - tw.from.y) * e,
          k: tw.from.k * Math.pow(tw.to.k / tw.from.k, e),
        };
        apply();
        if (p < 1) raf.current = requestAnimationFrame(step);
        else {
          tween.current = null;
          settle();
        }
      };
      raf.current = requestAnimationFrame(step);
    },
    [apply, clamp, settle]
  );

  /** bring one title to the center of the stage (`instant`: no glide, used for the first view) */
  const centerOn = useCallback(
    (e: SagaEntry, k?: number, instant = false) => {
      const view = viewRef.current;
      if (!view) return;
      const kk = Math.max(MIN_K, Math.min(MAX_K, k ?? Math.max(cam.current.k, 0.85)));
      const L = leftOf();
      const to = {
        x: L + (view.clientWidth - insetOf() - L) / 2 - (cardX(e) + geo.cw / 2) * kk,
        y: usableH() / 2 - (cardY(e) + geo.rail) * kk,
        k: kk,
      };
      if (instant) {
        tween.current = null;
        cam.current = clamp(to);
        apply();
        settle();
        return;
      }
      glide(to);
    },
    [cardX, cardY, glide, insetOf, usableH, leftOf, geo, clamp, apply, settle]
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const view = viewRef.current;
      if (!view) return;
      const k = Math.max(MIN_K, Math.min(MAX_K, cam.current.k * factor));
      const L = leftOf();
      const cx = L + (view.clientWidth - insetOf() - L) / 2;
      glide({
        x: cx - (cx - cam.current.x) * (k / cam.current.k),
        y: usableH() / 2 - (usableH() / 2 - cam.current.y) * (k / cam.current.k),
        k,
      });
    },
    [glide, insetOf, usableH, leftOf]
  );

  const reset = useCallback(() => {
    const k = fitK();
    glide({ x: 0, y: 0, k });
  }, [fitK, glide]);

  // ── attach gestures once
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const zoomAt = (sx: number, sy: number, factor: number) => {
      const k = Math.max(MIN_K, Math.min(MAX_K, cam.current.k * factor));
      tween.current = null;
      cam.current = clamp({
        k,
        x: sx - (sx - cam.current.x) * (k / cam.current.k),
        y: sy - (sy - cam.current.y) * (k / cam.current.k),
      });
      apply();
      settle();
    };

    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = view.getBoundingClientRect();
      // trackpad pinch arrives as wheel + ctrlKey; everything else pans the path
      if (ev.ctrlKey || ev.metaKey) {
        zoomAt(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * 0.01));
        return;
      }
      tween.current = null;
      const tall = world.h * cam.current.k > usableH() + 1;
      cam.current = clamp({
        ...cam.current,
        x: cam.current.x - ev.deltaX - (tall ? 0 : ev.deltaY),
        y: tall ? cam.current.y - ev.deltaY : cam.current.y,
      });
      apply();
    };

    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let moved = 0;

    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      moved = 0;
      tween.current = null;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      // deliberately WITHOUT setPointerCapture: capturing the pointer on the stage makes the click land
      // on the stage, not on the card. Movement is tracked via window so it keeps working outside the stage.
      view.dataset.grabbing = '';
    };
    const onMove = (ev: PointerEvent) => {
      const p = pointers.get(ev.pointerId);
      if (!p) return;
      const dx = ev.clientX - p.x;
      const dy = ev.clientY - p.y;
      p.x = ev.clientX;
      p.y = ev.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 1) {
        cam.current = clamp({ ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy });
        apply();
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = view.getBoundingClientRect();
        if (pinch > 0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch);
        pinch = d;
      }
    };
    const onUp = (ev: PointerEvent) => {
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (pointers.size === 0) delete view.dataset.grabbing;
      // a small drag counts as a click: let the card button handle it
      view.dataset.dragged = moved > 6 ? '' : 'no';
    };
    const onDouble = (ev: MouseEvent) => {
      const r = view.getBoundingClientRect();
      zoomAt(ev.clientX - r.left, ev.clientY - r.top, 1.6);
    };

    view.addEventListener('wheel', onWheel, { passive: false });
    view.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    view.addEventListener('dblclick', onDouble);
    return () => {
      view.removeEventListener('wheel', onWheel);
      view.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      view.removeEventListener('dblclick', onDouble);
      cancelAnimationFrame(raf.current);
    };
  }, [apply, clamp, settle, world.h]);

  // ── initial view: fit the path, or go straight to the targeted title
  const first = useRef(true);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const place = () => {
      if (!phoneKnown) return;
      const gaps = Math.max(1, saga.entries.length - 1);
      const next = Math.round(Math.max(geo.col, Math.min(geo.maxCol, (view.clientWidth * 0.88 - geo.padL - geo.padR - geo.cw - leftOf()) / gaps)));
      // spacing first: placing the camera before the cards move would put it in the wrong spot, and a
      // glide started now would be cancelled when the world (and the gesture effect) changes
      if (next !== col) {
        setCol(next);
        return;
      }
      if (first.current) {
        first.current = false;
        // v2: the first view always centres the selected title (the targeted one, else the start)
        if (wanted) centerOn(wanted, 1, true);
        else if (v2 && start) centerOn(start, 1, true);
        else {
          // start from the beginning of the path at a still-readable size; the ⤢ button shows everything
          // short sagas are scaled up to fill the stage; long ones stay at reading size
          const k0 = Math.min(1.6, Math.max(1, Math.min((view.clientWidth * 0.86) / world.w, (usableH() * 0.86) / world.h)));
          cam.current = clamp({ x: 0, y: 0, k: k0 });
          apply();
          settle();
        }
      } else {
        cam.current = clamp({ ...cam.current });
        apply();
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(view);
    return () => ro.disconnect();
  }, [apply, centerOn, clamp, settle, wanted, world, saga.entries.length, geo, leftOf, v2, start, col, phoneKnown]);

  const choose = (e: SagaEntry) => {
    const view = viewRef.current;
    if (view?.dataset.dragged === '') return; // just dragged, not selecting
    setPicked(e.key);
    centerOn(e);
  };

  // switching order: cards move on their own, the camera follows the selected title
  // nothing picked yet: follow the new "Start here" (first main-path title of the new order) instead of the old one
  const swap = (m: Mode) => {
    setMode(m);
    const idx = (x: SagaEntry) => (m === 'story' ? x.story : x.rel);
    const inNew = [...saga.entries].sort((a, b) => idx(a) - idx(b));
    const e = picked || wanted ? selected : inNew.find((x) => x.lane === saga.lanes[0]?.id) ?? inNew[0];
    if (e) requestAnimationFrame(() => setTimeout(() => centerOn(e), 60));
  };

  const released = (r: string) => {
    const [y, m] = r.split('-').map(Number);
    return m
      ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
      : String(y);
  };

  const byKey = new Map(saga.entries.map((e) => [e.key, e]));
  const color = (i: number) => LANE_COLORS[i % LANE_COLORS.length];
  const pos = selected ? index(selected) + 1 : 0;
  const neighbour = (step: -1 | 1) => (selected ? ordered[index(selected) + step] : undefined);
  const mapHref = (e: SagaEntry) => (e.count > 0 && e.tmdbId ? portalPath(`/${e.mediaType}/${e.tmdbId}`) || '/' : null);

  if (v2) {
    const selFilm = selected?.tmdbId && selected.mediaType ? `${selected.mediaType}:${selected.tmdbId}` : undefined;
    const selMap = selected ? mapHref(selected) : null;
    return (
      <div className={one ? 'rx-page rx-page--one rx-saga-page' : 'rx-page rx-saga-page'}>
        {one ? (
          // ONE_DOMAIN (round 2, C4): the shared page head; one segmented control in it (the lens). Story /
          // Release re-sorts the stage, so it lives in the stage toolbar below.
          <PageHeader
            lens
            before={
              <a className="link-back" href={portalPath('/timeline') || '/timeline'}>
                <ArrowLeft aria-hidden="true" />
                {t('tl.index.back')}
              </a>
            }
            title={saga.name}
            lead={<span className="rx-saga-tip1">{saga.tip[loc]}</span>}
            meta={`${t('tl.count', { n: saga.total })}${saga.twoOrders ? ` · ${t('tl.index.two')}` : ''}`}
            aside={<ExploreLens current="order" film={selFilm} sagaId={saga.id} hasMap={!!selected && selected.count > 0} />}
          />
        ) : (
        <header className="rx-head rx-saga-headv2">
          <div className="rx-head-copy">
            <a className="rx-kicker" href={portalPath('/timeline') || '/timeline'}>{t('tl.index.back')}</a>
            <h1 className="rx-title">{saga.name}</h1>
            <p className="rx-meta">
              {t('tl.count', { n: saga.total })}
              {/* only where it is true (review S12) */}
              {saga.twoOrders ? ` · ${t('tl.index.two')}` : ''}
            </p>
            <p className="rx-saga-tip">{saga.tip[loc]}</p>
          </div>
          <div className="rx-saga-controls">
            <ExploreLens current="order" film={selFilm} sagaId={saga.id} hasMap={!!selected && selected.count > 0} />
            {saga.twoOrders && (
              <div className="rx-lens rx-seg" role="group" aria-label={t('tl.mode')}>
                {(['story', 'release'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => swap(m)}>
                    {t(m === 'story' ? 'rx.tl.storyOrder' : 'rx.tl.releaseOrder')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>
        )}

        <div className="rx-sstage" style={{ ['--saga-h' as string]: `${world.h + 96}px` }}>
          {one ? (
            // the stage toolbar: [Order: Story | Release] then − + Fit 100% (round 2, C4; Uli M7's visible label)
            <div className="rx-szoom rx-szoom1">
              {saga.twoOrders && (
                <div className="rx-sorder">
                  <span className="rx-sorder-label" id="rx-sorder-l">{t('tl.mode')}</span>
                  <div className="seg" role="group" aria-labelledby="rx-sorder-l">
                    {(['story', 'release'] as const).map((m) => (
                      <button key={m} type="button" className="seg-item" aria-pressed={mode === m} onClick={() => swap(m)}>
                        {t(m === 'story' ? 'rx.tl.story' : 'rx.tl.release')}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="rx-stools">
                <button type="button" className="btn btn--icon" onClick={() => zoomBy(1 / 1.35)} aria-label={t('tl.zoomOut')}>
                  <Minus aria-hidden="true" />
                </button>
                <button type="button" className="btn btn--icon" onClick={() => zoomBy(1.35)} aria-label={t('tl.zoomIn')}>
                  <Plus aria-hidden="true" />
                </button>
                <button type="button" className="btn btn--secondary" onClick={reset} aria-label={t('tl.fit')}>
                  {t('rx.tl.fit')}
                </button>
                <span className="rx-szoom-pct" aria-hidden="true">{zoomPct}%</span>
              </div>
            </div>
          ) : (
          <div className="rx-szoom">
            <button type="button" className="rx-btn" onClick={() => zoomBy(1 / 1.35)} aria-label={t('tl.zoomOut')}>
              <Minus aria-hidden="true" />
            </button>
            <button type="button" className="rx-btn" onClick={() => zoomBy(1.35)} aria-label={t('tl.zoomIn')}>
              <Plus aria-hidden="true" />
            </button>
            <button type="button" className="rx-btn" onClick={reset} aria-label={t('tl.fit')}>
              {t('rx.tl.fit')}
            </button>
            <span className="rx-szoom-pct" aria-hidden="true">{zoomPct}%</span>
          </div>
          )}

          <div className="rx-sview" ref={viewRef}>
            <div className="rx-strack" ref={trackRef} style={{ width: world.w, height: world.h }}>
              <svg className="rx-sforks" width={world.w} height={world.h} aria-hidden="true">
                {saga.lanes.map((l) => {
                  const own = ordered.filter((e) => e.lane === l.id);
                  const parent = l.fork ? byKey.get(l.fork) : undefined;
                  if (!own.length || !parent) return null;
                  const x = Math.min(cardX(parent), cardX(own[0])) - 11;
                  const y1 = cardY(parent) + geo.ph / 2;
                  const y2 = cardY(own[0]) + geo.ph / 2;
                  return (
                    <path
                      key={l.id}
                      d={`M${cardX(parent)} ${y1} H${x} V${y2} H${cardX(own[0])}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </svg>

              {ordered.map((e) => (
                <button
                  key={e.key}
                  type="button"
                  className="rx-scard"
                  data-sel={selected?.key === e.key ? '' : undefined}
                  data-missing={e.jellyfinId ? undefined : ''}
                  aria-pressed={selected?.key === e.key}
                  style={{ width: geo.cw, transform: `translate3d(${cardX(e)}px, ${cardY(e)}px, 0)` }}
                  onClick={() => choose(e)}
                  onFocus={() => centerOn(e)}
                >
                  <span className="rx-sposter" style={{ height: geo.ph }}>
                    {e.jellyfinId && jellyfinUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={posterUrl(e.jellyfinId, jellyfinUrl, 220)} alt="" draggable={false} loading="lazy" />
                    ) : null}
                    {viewer.isWatched(e.mediaType, e.tmdbId) && (
                      <span className="rx-sseen" role="img" aria-label={t('viewer.watched')} title={t('viewer.watched')}>✓</span>
                    )}
                  </span>
                  <span className="rx-scap">
                    <b title={e.title}>{e.title}</b>
                    <small>{e.jellyfinId ? (mode === 'story' ? e.when ?? released(e.release) : released(e.release)) : t('tl.missing')}</small>
                  </span>
                </button>
              ))}
            </div>

            {/* lane labels: fixed on the left (gutter) or above each lane (phones); vertical follow only */}
            {saga.lanes.length > 0 && (
              <div className="rx-slabels" data-phone={phone ? '' : undefined} aria-hidden="true">
                <div ref={labelsRef} className="rx-slabels-in">
                  {saga.lanes.map((l, i) => (
                    <span key={l.id} style={{ ['--y' as string]: `${geo.top + i * geo.laneH + (phone ? 0 : geo.ph / 2 - 12)}px` }}>
                      {l.label[loc]}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="rx-shint">{t('rx.tl.hint')}</p>
          </div>

          {selected && (
            <aside className="rx-spanel" ref={panelRef} aria-live="polite" aria-label={t('rx.tl.selected')}>
              <p className="rx-spanel-kicker">{t('rx.tl.selected')}</p>
              <div className="rx-spanel-head">
                <span className="rx-spanel-poster">
                  {selected.jellyfinId && jellyfinUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={posterUrl(selected.jellyfinId, jellyfinUrl, 160)} alt="" />
                  ) : null}
                </span>
                <div>
                  <h2 className="rx-spanel-title">{selected.title}</h2>
                  <p className="rx-spanel-meta">
                    {[selected.year, selected.mediaType === 'tv' ? t('tl.series') : t('rx.movie'), t(mode === 'story' ? 'tl.posStory' : 'tl.posRelease', { n: pos, total: saga.total })]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {mode === 'story' && selected.when && <p className="rx-spanel-meta">{t('rx.tl.setIn', { when: selected.when })}</p>}
                  {!selected.jellyfinId && <p className="rx-spanel-meta">{t('tl.missing')}</p>}
                </div>
              </div>
              {selected.note && <p className="rx-spanel-note">{selected.note[loc]}</p>}
              <div className="rx-spanel-actions">
                {selected.jellyfinId ? (
                  <WatchButton href={watchUrl(selected.jellyfinId, jellyfinUrl, serverId)} className={mainCls} item={selected.jellyfinId} arrow>
                    {t('tl.watch')}
                  </WatchButton>
                ) : (
                  // not on Surflix: Request it is the panel's one accent (review Q3); signed out the bar's Get access is
                  <a className={mainCls} href={one ? `/catalog?q=${encodeURIComponent(selected.title)}` : hubHref(`/browse?q=${encodeURIComponent(selected.title)}`)}>
                    {t('tl.request')}
                  </a>
                )}
                {selMap && (
                  // README: the title page (stage 3) does not exist yet, so this opens the film map
                  <a className={one ? 'btn btn--quiet' : 'rx-btn rx-btn--text'} href={selMap}>
                    {t('tl.map')}
                    <ArrowRight aria-hidden="true" />
                  </a>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="ref-detail-top ref-saga-head">
        <p className="ref-back">
          <a href={portalPath('/timeline') || '/timeline'}>← {t('tl.index.back')}</a>
        </p>
        <h1 className="ref-detail-title ref-display">
          <span className="ref-line">
            <span>{saga.name}</span>
          </span>
        </h1>
        <p className="ref-detail-sub">{saga.tip[loc]}</p>
        <div className="ref-detail-actions ref-saga-actions">
          {saga.twoOrders ? (
            <div className="ref-saga-seg" role="group" aria-label={t('tl.mode')}>
              {(['story', 'release'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => swap(m)}>
                  {t(`tl.${m}`)}
                </button>
              ))}
            </div>
          ) : (
            <p className="ref-saga-single">{t('tl.sameOrder')}</p>
          )}
          <p className="ref-saga-count">{t('tl.count', { n: saga.total })}</p>
          {viewer.status === 'out' && (
            <button type="button" className="ref-saga-signin" onClick={() => viewer.openLogin()}>
              {t('viewer.signin')}
            </button>
          )}
          {viewer.status === 'in' &&
            (upNext ? (
              <button type="button" className="ref-saga-upnext" onClick={() => choose(upNext)}>
                {t('viewer.upNext')}: {upNext.title} →
              </button>
            ) : (
              <p className="ref-saga-count">{t('viewer.allDone')}</p>
            ))}
        </div>
        {saga.lanes.length > 1 && (
          <ul className="ref-legend ref-saga-lanes">
            {saga.lanes.map((l, i) => (
              <li key={l.id}>
                <span className="ref-mark" style={{ ['--c' as string]: color(i) }} />
                {l.label[loc]}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* dark field around the framed stage, so the page background never shows at its sides or below */}
      <div className="ref-saga-field">
        <div className="ref-stage ref-saga-stage" style={{ ['--saga-h' as string]: `${world.h + 56}px` }}>
          <div className="ref-stage-view" ref={viewRef}>
            <div className="ref-saga-track" ref={trackRef} style={{ width: world.w, height: world.h }}>
              <svg className="ref-saga-rails" width={world.w} height={world.h} aria-hidden="true">
                <g key={mode}>
                  {saga.lanes.map((l, i) => {
                    const own = ordered.filter((e) => e.lane === l.id);
                    if (!own.length) return null;
                    const y = TOP + i * LANE_H + RAIL;
                    const x1 = cardX(own[0]) + CW / 2;
                    const x2 = cardX(own[own.length - 1]) + CW / 2;
                    const parent = l.fork ? byKey.get(l.fork) : undefined;
                    return (
                      <g key={l.id} stroke={color(i)} fill="none" strokeWidth={3} strokeLinecap="round">
                        <path d={`M${x1} ${y} H${x2}`} />
                        {parent && (
                          <path
                            d={`M${cardX(parent) + CW / 2} ${cardY(parent) + RAIL} H${cardX(parent) - col / 2 + CW / 2} V${y} H${x1}`}
                            strokeDasharray="2 9"
                            strokeLinejoin="round"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>

              {ordered.map((e) => {
                const li = laneOf(e.lane);
                return (
                  <button
                    key={e.key}
                    type="button"
                    className="ref-saga-card"
                    data-sel={selected?.key === e.key ? '' : undefined}
                    data-missing={e.jellyfinId ? undefined : ''}
                    data-watched={viewer.isWatched(e.mediaType, e.tmdbId) ? '' : undefined}
                    aria-pressed={selected?.key === e.key}
                    style={{
                      width: CW,
                      transform: `translate3d(${cardX(e)}px, ${cardY(e)}px, 0)`,
                      ['--lane' as string]: color(li),
                    }}
                    onClick={() => choose(e)}
                    onFocus={() => centerOn(e)}
                  >
                    {e.key === start?.key && <span className="ref-saga-start">{t('tl.start')}</span>}
                    <span className="ref-frame" style={{ height: PH }}>
                      {e.jellyfinId && jellyfinUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={posterUrl(e.jellyfinId, jellyfinUrl, 220)} alt="" draggable={false} loading="lazy" />
                      ) : (
                        <span className="ref-saga-ghost">{t('tl.missing')}</span>
                      )}
                      {viewer.isWatched(e.mediaType, e.tmdbId) && (
                        <span className="ref-saga-seen" role="img" aria-label={t('viewer.watched')} title={t('viewer.watched')}>✓</span>
                      )}
                    </span>
                    <i className="ref-saga-dot" style={{ top: RAIL - 6 }} />
                    <span className="ref-saga-cap">
                      <b>{e.title}</b>
                      <small>{mode === 'story' ? e.when ?? released(e.release) : released(e.release)}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="ref-stage-hint">{t('tl.hint')}</p>

            <div className="ref-saga-zoom" ref={zoomRef}>
              <button type="button" onClick={() => zoomBy(1 / 1.35)} aria-label={t('tl.zoomOut')}>
                −
              </button>
              <span aria-hidden="true">{zoomPct}%</span>
              <button type="button" onClick={() => zoomBy(1.35)} aria-label={t('tl.zoomIn')}>
                +
              </button>
              <button type="button" onClick={reset} aria-label={t('tl.fit')}>
                ⤢
              </button>
            </div>
          </div>

          {selected && (
            <aside className="ref-panel" ref={panelRef} aria-live="polite">
              <p className="ref-panel-rel">
                {t(mode === 'story' ? 'tl.posStory' : 'tl.posRelease', { n: pos, total: saga.total })}
              </p>
              <h3>
                {selected.title}
                <small>{selected.year}</small>
              </h3>
              <p>
                {[selected.mediaType === 'tv' ? t('tl.series') : null, mode === 'story' ? selected.when : null, t('tl.released', { when: released(selected.release) })]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {selected.note && <p>{selected.note[loc]}</p>}

              <div className="ref-panel-actions">
                {selected.jellyfinId ? (
                  <>
                    <WatchButton href={watchUrl(selected.jellyfinId, jellyfinUrl, serverId)} item={selected.jellyfinId}>
                      {t('tl.watch')}
                    </WatchButton>
                    <WatchLaterButton mediaType={selected.mediaType} tmdbId={selected.tmdbId} />
                  </>
                ) : (
                  <a className="ref-btn" href={hubHref(`/browse?q=${encodeURIComponent(selected.title)}`)}>
                    {t('tl.request')}
                  </a>
                )}
              </div>

              {selected.tmdbId && selected.mediaType && (
                <LensSwitch
                  current="order"
                  mediaType={selected.mediaType}
                  tmdbId={selected.tmdbId}
                  sagaId={saga.id}
                  hasMap={selected.count > 0}
                />
              )}

              <div className="ref-saga-step">
                {neighbour(-1) && (
                  <button type="button" onClick={() => choose(neighbour(-1) as SagaEntry)}>
                    ← {neighbour(-1)?.title}
                  </button>
                )}
                {neighbour(1) && (
                  <button type="button" onClick={() => choose(neighbour(1) as SagaEntry)}>
                    {t('tl.next')}: {neighbour(1)?.title} →
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </>
  );
}
