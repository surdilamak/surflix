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
 *
 * Lines (owner, 2027-01-02): each lane has a thin rail through its cards in the current order (the watch
 * path, at poster mid-height, under the posters); a lane that forks off another is joined to its parent
 * by a dashed line. Phones keep every lane compacted to its own first card, so instead of a cross-lane
 * fork line the lane opens with a short dashed marker and "Branches from {title}": no
 * line ever leaves its own lane band. Below 1024 (where the panel used to sit static under the stage)
 * a tapped card opens the panel as a bottom sheet (RefSheet, shared with the film map).
 */
'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';
import { RefSheet, SHEET_QUERY } from './ref-sheet';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl, watchUrl } from '@/lib/jellyfin';
import { useLang } from './lang-provider';
import { useViewer } from './viewer-provider';
import { WatchButton } from './watch-link';
import type { SagaFull, SagaEntry } from '@/lib/connections';
import { ExploreLens } from './v2/explore-lens';
import { usePageAccent } from './v2/accent';
import { PageHeader } from '@/components/guest/page-header';
import { sagaCardLabel } from '@/lib/saga-label';
import { FIT_QUERY, useStageFit } from './v2/stage-fit';

type Mode = 'story' | 'release';

/** Path geometry in "world px" (before zoom): frame 107:3983 (92×138 posters, 112 apart). */
interface Geo { col: number; cw: number; ph: number; rail: number; laneH: number; padL: number; padR: number; top: number; label: number; maxCol: number }
/** caption block under a poster: 10px gap + title (2 lines max) + date line (2 lines max, clamped in CSS) */
const CAP_H = 10 + 72;
/** clear space between one lane's captions and the next lane; the desktop fork's horizontal run sits in its middle */
const LANE_GAP = 16;
const GEO_V2: Geo = { col: 112, cw: 92, ph: 138, rail: 69, laneH: 138 + CAP_H + LANE_GAP, padL: 24, padR: 40, top: 24, label: 0, maxCol: 132 };
/** phones: the dashed marker before "Branches from {title}" and the gap after it */
const MARK_W = 20;
const MARK_GAP = 8;
// phones: each lane label sits above its lane, so the lane gets 28px more
const GEO_V2_PHONE: Geo = { ...GEO_V2, laneH: GEO_V2.laneH + 28, label: 28, padL: 16, top: 8 };
/** v2 desktop: width of the fixed lane-label gutter on the left of the stage */
const GUTTER = 136;
/** phones: height of the "Branches from {title}" row that opens a forked lane */
const FORK_H = 24;
const MIN_K = 0.2;
const MAX_K = 2.4;
/** px of the page under the stage left above the fold (owner 2027-01-02: the stage fits the screen + a peek) */
const FIT_PEEK = 64;
/** px kept clear at the top and bottom of the first, fitted view: the how-to line sits over the stage's top edge */
const FIT_HINT = 48;
/** the first view never opens below this zoom: under 0.55 the captions are hidden (`data-far`), see apply() */
const FIT_MIN_K = 0.55;
/**
 * From 1024 (the floating panel is there) a path taller than the stage may be dragged this far below the stage's
 * top, so the first lane is never under the how-to line at the top-left corner
 */
const HINT_PAD = 24;

/**
 * The saga tip under the title (owner 2027-01-02): two lines, then "More" / "Less". The button only shows when
 * the text actually overflows two lines; it toggles the full text in place (aria-expanded, aria-controls).
 */
function SagaTip({ text }: { text: string }) {
  const { t } = useLang();
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOver(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);
  return (
    <>
      <span ref={ref} id={id} className="rx-saga-tip1" data-clamp={open ? undefined : ''}>
        {text}
      </span>
      {(over || open) && (
        <button type="button" className="rx-tipmore" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {open ? t('tl.tipLess') : t('tl.tipMore')}
        </button>
      )}
    </>
  );
}

export function SagaStage({
  saga,
  film,
  jellyfinUrl,
  serverId,
}: {
  saga: SagaFull;
  /** "movie:123" — the title targeted from the connection map or search */
  film?: string;
  jellyfinUrl: string;
  serverId?: string;
}) {
  const { t, lang } = useLang();
  const accent = usePageAccent();
  // (round 2, C2.4/C2.7): the panel's main action is the shared .btn; orange only signed in (Watch /
  // Request commit), a secondary status signed out
  const mainCls = `btn btn--lg ${accent ? 'btn--primary' : 'btn--secondary'}`;
  const { portalPath } = usePortal();
  const viewer = useViewer();

  // opens in the order the saga's tip recommends (sagas.txt `@order`), so the toggle and "Start here" agree with it
  const [mode, setMode] = useState<Mode>(saga.defaultOrder);
  const [picked, setPicked] = useState<string | null>(null);
  // v2 on phones: labels above lanes instead of a gutter
  const [phone, setPhone] = useState(false);
  // v2: the first placement waits until the phone/desktop geometry is known
  const [phoneKnown, setPhoneKnown] = useState(false);
  useEffect(() => {
    
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => {
      setPhone(mq.matches);
      setPhoneKnown(true);
    };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // below 1024 the panel is a bottom sheet opened by a tap (the breakpoint where .rx-spanel stops floating)
  const [sheetMode, setSheetMode] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(SHEET_QUERY);
    const on = () => {
      setSheetMode(mq.matches);
      if (!mq.matches) setSheetOpen(false);
    };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const geo = (phone ? GEO_V2_PHONE : GEO_V2);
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
  const byKey = useMemo(() => new Map(saga.entries.map((e) => [e.key, e])), [saga.entries]);
  /** lanes whose fork parent is in this saga and that have cards of their own */
  const forked = useMemo(
    () => saga.lanes.map((l) => !!(l.fork && byKey.has(l.fork) && saga.entries.some((e) => e.lane === l.id))),
    [saga.lanes, saga.entries, byKey]
  );
  /** top of each lane band; on phones a forked lane is FORK_H taller for its "Branches from" row */
  const lanes = useMemo(() => {
    const top: number[] = [];
    let y = geo.top;
    saga.lanes.forEach((_, i) => {
      top.push(y);
      y += geo.laneH + (phone && forked[i] ? FORK_H : 0);
    });
    return { top, bottom: y };
  }, [saga.lanes, geo, phone, forked]);
  /**
   * Phones (UX audit 2027-01 M2): each lane starts at the left edge with its own first card, so no lane opens as an
   * empty band whose cards sit far right on the shared axis. Cards keep their order inside the lane; the shared
   * left-to-right axis across lanes (and the fork connectors that draw it) is a desktop/tablet thing.
   */
  const laneRank = useMemo(() => {
    const seen = new Map<string, number>();
    const rank = new Map<string, number>();
    for (const e of ordered) {
      const n = seen.get(e.lane) ?? 0;
      rank.set(e.key, n);
      seen.set(e.lane, n + 1);
    }
    return { rank, longest: Math.max(1, ...seen.values()) };
  }, [ordered]);
  const slots = phone ? laneRank.longest : saga.entries.length;
  const world = useMemo(
    () => ({ w: geo.padL + geo.padR + (slots - 1) * col + geo.cw, h: Math.max(lanes.bottom, geo.top + geo.laneH) }),
    [slots, lanes.bottom, col, geo]
  );

  // from 1024 the view fits the first screen below the page head and the toolbar, less a peek; a short saga gets a
  // shorter stage (never more than its lanes need at full size)
  useStageFit(viewRef, () => ({ peek: FIT_PEEK, min: 300, max: Math.min(760, Math.max(360, world.h + 96)) }), [world.h]);
  const cardX = useCallback(
    (e: SagaEntry) => geo.padL + (phone ? laneRank.rank.get(e.key) ?? 0 : index(e)) * col,
    [index, col, geo, phone, laneRank]
  );
  // v2 phones: the card sits under its lane label (and under the "Branches from" row of a forked lane)
  const cardY = useCallback(
    (e: SagaEntry) => {
      const i = laneOf(e.lane);
      return (lanes.top[i] ?? geo.top) + geo.label + (phone && forked[i] ? FORK_H : 0);
    },
    [laneOf, geo, lanes, phone, forked]
  );

  // title targeted from outside (film map / search)
  const wanted = film ? saga.entries.find((e) => e.tmdbId && `${e.mediaType}:${e.tmdbId}` === film) : undefined;
  const start = ordered.find((e) => e.lane === saga.lanes[0]?.id) ?? ordered[0];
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
  const leftOf = useCallback(() => (!phone && saga.lanes.length > 0 ? GUTTER : 0), [phone, saga.lanes.length]);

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
    c.y = h <= vh ? (vh - h) / 2 : Math.min(insetOf() > 0 ? HINT_PAD : 0, Math.max(vh - h, c.y));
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

  const centerOnRef = useRef(centerOn);
  useEffect(() => {
    centerOnRef.current = centerOn;
  }, [centerOn]);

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
      const gaps = Math.max(1, slots - 1);
      const next = Math.round(Math.max(geo.col, Math.min(geo.maxCol, (view.clientWidth * 0.88 - geo.padL - geo.padR - geo.cw - leftOf()) / gaps)));
      // spacing first: placing the camera before the cards move would put it in the wrong spot, and a
      // glide started now would be cancelled when the world (and the gesture effect) changes
      if (next !== col) {
        setCol(next);
        return;
      }
      if (first.current) {
        first.current = false;
        // v2: the first view always centres the selected title (the targeted one, else the start). From 1024
        // (owner 2027-01-02) it opens at the zoom that fits every lane into the stage's height, but never below
        // FIT_MIN_K; a saga that then still fits the width sits centred, a longer one starts at its title.
        // The centre is the usable area (left of the floating panel: insetOf), so no card opens under the panel.
        // (the top FIT_HINT px stay clear for the how-to line over the stage's top-left corner). The floor keeps the
        // captions readable (owner, 2027-01-02 follow-up); lanes that do not fit are one drag away.
        const k0 = window.matchMedia(FIT_QUERY).matches ? Math.max(FIT_MIN_K, Math.min(1, (usableH() - FIT_HINT) / world.h)) : 1;
        if (wanted) centerOn(wanted, k0, true);
        else if (start) centerOn(start, k0, true);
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
  }, [apply, centerOn, clamp, settle, wanted, world, slots, geo, leftOf, start, col, phoneKnown, usableH]);

  const choose = (e: SagaEntry, el: HTMLElement) => {
    const view = viewRef.current;
    if (view?.dataset.dragged === '') return; // just dragged, not selecting
    setPicked(e.key);
    centerOn(e);
    if (sheetMode) {
      openerRef.current = el;
      setSheetOpen(true);
    }
  };

  // switching order: cards move on their own, the camera follows the selected title
  // nothing picked yet: follow the new "Start here" (first main-path title of the new order) instead of the old one
  const swap = (m: Mode) => {
    setMode(m);
    const idx = (x: SagaEntry) => (m === 'story' ? x.story : x.rel);
    const inNew = [...saga.entries].sort((a, b) => idx(a) - idx(b));
    const e = picked || wanted ? selected : inNew.find((x) => x.lane === saga.lanes[0]?.id) ?? inNew[0];
    // through the ref: the centerOn of this render still holds the old order's card positions
    if (e) requestAnimationFrame(() => setTimeout(() => centerOnRef.current(e), 60));
  };

  const released = (r: string) => {
    const [y, m] = r.split('-').map(Number);
    return m
      ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
      : String(y);
  };

  const pos = selected ? index(selected) + 1 : 0;
  const mapHref = (e: SagaEntry) => (e.count > 0 && e.tmdbId ? portalPath(`/${e.mediaType}/${e.tmdbId}`) || '/' : null);

  const selFilm = selected?.tmdbId && selected.mediaType ? `${selected.mediaType}:${selected.tmdbId}` : undefined;
  const selMap = selected ? mapHref(selected) : null;
  // the panel's content, shared by the floating panel (from 1024) and the bottom sheet (below)
  const panelBody = (selected: SagaEntry, titleId?: string) => (
    <>
      <div className="rx-spanel-head">
        <span className="rx-spanel-poster">
          {selected.jellyfinId && jellyfinUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={posterUrl(selected.jellyfinId, jellyfinUrl, 160)} alt="" />
          ) : null}
        </span>
        <div>
          <h2 className="rx-spanel-title" id={titleId}>{selected.title}</h2>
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
          <a className={mainCls} href={`/catalog?q=${encodeURIComponent(selected.title)}`}>
            {t('tl.request')}
          </a>
        )}
        {selMap && (
          // README: the title page (stage 3) does not exist yet, so this opens the film map
          <a className="btn btn--quiet" href={selMap}>
            {t('tl.map')}
            <ArrowRight aria-hidden="true" />
          </a>
        )}
      </div>
    </>
  );

  return (
    <div className="rx-page rx-page--one rx-saga-page">
      <PageHeader
        lens
        before={
          <a className="link-back" href={portalPath('/timeline') || '/timeline'}>
            <ArrowLeft aria-hidden="true" />
            {t('tl.index.back')}
          </a>
        }
        title={saga.name}
        lead={<SagaTip text={saga.tip[loc]} />}
        meta={`${t('tl.count', { n: saga.total })}${saga.twoOrders ? ` · ${t('tl.index.two')}` : ''}`}
        aside={<ExploreLens current="order" film={selFilm} sagaId={saga.id} hasMap={!!selected && selected.count > 0} />}
      />

      <div className="rx-sstage" style={{ ['--saga-h' as string]: `${world.h + 96}px` }}>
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

        <div className="rx-sview" ref={viewRef}>
          {/* from 1024 the track is clipped (and faded) at the floating panel's edge: no card ever sits under it */}
          <div className="rx-sclip">
          <div className="rx-strack" ref={trackRef} style={{ width: world.w, height: world.h }}>
            <svg className="rx-slines" width={world.w} height={world.h} aria-hidden="true">
              {/* keyed by order and layout: the lines fade in again once the cards have moved (no fade with reduced motion) */}
              <g key={`${mode}-${phone ? 'p' : 'd'}-${col}`} className="rx-slines-g">
                {saga.lanes.map((l, i) => {
                  const own = ordered.filter((e) => e.lane === l.id);
                  if (!own.length) return null;
                  const first = own[0];
                  const last = own[own.length - 1];
                  const y = cardY(first) + geo.ph / 2;
                  const parent = forked[i] && l.fork ? byKey.get(l.fork) : undefined;
                  let fork: string | null = null;
                  if (parent && phone) {
                    // an inline marker at the "Branches from" row's text mid-height; no vertical part, so it stays in its lane
                    const my = cardY(first) - FORK_H / 2 - 2;
                    fork = `M${cardX(first)} ${my} H${cardX(first) + MARK_W}`;
                  } else if (parent) {
                    // out of the parent's poster low on its left, down beside it, then along the clear gap under the
                    // parent lane's captions (never on a rail), down beside the first card, into it at mid-height
                    const px = cardX(parent) - 11;
                    const fx = cardX(first) - 11;
                    const run = cardY(parent) + geo.ph + CAP_H + LANE_GAP / 2;
                    fork = `M${cardX(parent)} ${cardY(parent) + geo.ph - 12} H${px} V${run} H${fx} V${y} H${cardX(first)}`;
                  }
                  return (
                    <g key={l.id}>
                      {own.length > 1 && <path className="rx-srail" data-lane={l.id} d={`M${cardX(first) + geo.cw / 2} ${y} H${cardX(last) + geo.cw / 2}`} />}
                      {fork && <path className={phone ? 'rx-sfork rx-sfork--mark' : 'rx-sfork'} data-lane={l.id} d={fork} />}
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* phones: a forked lane opens with where it branches from (the fork line itself would cross lanes) */}
            {phone &&
              saga.lanes.map((l, i) => {
                const parent = forked[i] && l.fork ? byKey.get(l.fork) : undefined;
                const first = ordered.find((e) => e.lane === l.id);
                if (!parent || !first) return null;
                return (
                  <span
                    key={l.id}
                    className="rx-sbranch"
                    style={{ transform: `translate3d(${cardX(first) + MARK_W + MARK_GAP}px, ${cardY(first) - FORK_H - 2}px, 0)`, height: FORK_H, maxWidth: world.w - cardX(first) - MARK_W - MARK_GAP - geo.padR / 2 }}
                  >
                    {t('tl.branchesFrom', { title: parent.title })}
                  </span>
                );
              })}

            {ordered.map((e) => {
              const when = e.jellyfinId ? (mode === 'story' ? e.when ?? released(e.release) : released(e.release)) : t('tl.missing');
              const seen = viewer.isWatched(e.mediaType, e.tmdbId);
              return (
              <button
                key={e.key}
                type="button"
                className="rx-scard"
                data-lane={e.lane}
                data-sel={selected?.key === e.key ? '' : undefined}
                data-missing={e.jellyfinId ? undefined : ''}
                aria-pressed={selected?.key === e.key}
                // the card shows a short label (M4); the accessible name keeps the full title
                aria-label={[e.title, when, seen ? t('viewer.watched') : ''].filter(Boolean).join(', ')}
                style={{ width: geo.cw, transform: `translate3d(${cardX(e)}px, ${cardY(e)}px, 0)` }}
                onClick={(ev) => choose(e, ev.currentTarget)}
                onFocus={() => centerOn(e)}
              >
                <span className="rx-sposter" style={{ height: geo.ph }}>
                  {e.jellyfinId && jellyfinUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={posterUrl(e.jellyfinId, jellyfinUrl, 220)} alt="" draggable={false} loading="lazy" />
                  ) : null}
                  {seen && (
                    <span className="rx-sseen" role="img" aria-label={t('viewer.watched')} title={t('viewer.watched')}>✓</span>
                  )}
                </span>
                <span className="rx-scap">
                  <b title={e.title}>{sagaCardLabel(e.title, saga.name)}</b>
                  <small>{when}</small>
                </span>
              </button>
              );
            })}
          </div>
          </div>

          {/* lane labels: fixed on the left (gutter) or above each lane (phones); vertical follow only */}
          {saga.lanes.length > 0 && (
            <div className="rx-slabels" data-phone={phone ? '' : undefined} aria-hidden="true">
              <div ref={labelsRef} className="rx-slabels-in">
                {saga.lanes.map((l, i) => (
                  <span key={l.id} style={{ ['--y' as string]: `${(lanes.top[i] ?? geo.top) + (phone ? 0 : geo.ph / 2 - 12)}px` }}>
                    {l.label[loc]}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="rx-shint">{t('rx.tl.hint')}</p>
        </div>

        {selected && !sheetMode && (
          <aside className="rx-spanel" ref={panelRef} aria-live="polite" aria-label={t('rx.tl.selected')}>
            <p className="rx-spanel-kicker">{t('rx.tl.selected')}</p>
            {panelBody(selected)}
          </aside>
        )}
      </div>

      {sheetMode && (
        <RefSheet
          open={sheetOpen && !!selected}
          onClose={() => setSheetOpen(false)}
          labelledBy="rx-ssheet-title"
          closeLabel={t('galaxy.close')}
          opener={openerRef}
        >
          {selected && (
            <div className="rx-spanel">
              <p className="rx-spanel-kicker">{t('rx.tl.selected')}</p>
              {panelBody(selected, 'rx-ssheet-title')}
            </div>
          )}
        </RefSheet>
      )}
    </div>
  );
}
