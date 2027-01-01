/**
 * Galaxy — the whole library as a sky: one dot per title, lines = connections.
 * Titles that share a story, creator, or look float close together (layout computed on the server).
 * Own 2D canvas (no library): pan, zoom (scroll & pinch), hover, click for the panel,
 * and "fly" to a title via search or the neighbor list.
 *
 * `v2` (IA stage 2 round 2, Figma 109:4064 / 109:4646 / 117:4127 / 118:4196): same sky, same canvas
 * and input; new chrome. Lens switch, "Fly to a title" and the filter chips (with an off state) float
 * top-left; the hint, a minus/plus/Fit zoom row and the count bottom-left; the "Selected" panel
 * top-right shows the connection count per type (types turned off are muted) and one accent, Open its
 * map. On phones the panel is a bottom sheet with a peek and an open state. With every type turned
 * off, a message says so and offers Turn all on. Under prefers-reduced-motion the sky does not turn,
 * the camera jumps instead of gliding and nothing fades: a static map.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Minus, Plus, X } from 'lucide-react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl, watchUrl } from '@/lib/jellyfin';
import { REL_COLOR, REL_VAR } from '@/lib/portal-data';
import { useLang } from './lang-provider';
import { SearchBox } from './search-box';
import { LensSwitch } from './lens-switch';
import { useViewer } from './viewer-provider';
import { WatchButton } from './watch-link';
import { ExploreLens } from './v2/explore-lens';
import { useMainBtn } from './v2/accent';
import { useOneDomain } from '@/components/one-domain-context';

// [tmdbId, mediaType, title, year, jellyfinId, degree, cluster, x, y]
type N = [number, string, string, number | null, string | null, number, number, number, number];
// [a, b, relIndex, srcIsA, pending, kind|null]
type E = [number, number, number, number, number?, (string | null)?];
export interface GalaxyData {
  rels: string[];
  nodes: N[];
  edges: E[];
  /** admin only: may preview connections awaiting review */
  /** "movie:123" -> saga id */
  sagas?: Record<string, string>;
  canPreview?: boolean;
  preview?: boolean;
  pendingCount?: number;
}

const PALETTE = ['#f7941d', '#4f8ff0', '#34c3a0', '#e0405f', '#c77dff', '#d9d4c4', '#ffd166', '#7bdff2', '#ff9aa2', '#a3e635'];
const BG = '#05070a';
const PRIORITY = ['homage', 'inspired', 'visual', 'remake', 'talent', 'director', 'universe'];

const radiusOf = (deg: number) => 2 + Math.sqrt(deg) * 1.25;

const EMPTY: GalaxyData = { rels: [], nodes: [], edges: [] };

export function Galaxy({
  data: input,
  onPreview,
  v2 = false,
}: {
  data: GalaxyData | null;
  onPreview?: (on: boolean) => void;
  /** IA stage 2 round 2 chrome (see the header) */
  v2?: boolean;
}) {
  const data = input ?? EMPTY;
  const { t, rel } = useLang();
  const one = useOneDomain();
  // ONE_DOMAIN (round 2, C2.7): opening a map is navigation, never orange
  const mainBtn = useMainBtn(); // flag off only
  const goBtn = one ? 'btn btn--secondary' : mainBtn;
  const quiet = one ? 'btn btn--quiet' : 'rx-btn rx-btn--text';
  const viewer = useViewer();
  const config = useAppConfig();
  const { portalPath } = usePortal();

  const wrapRef = useRef<HTMLDivElement>(null);

  // the Galaxy fills the screen below the bar, so measure the bar instead of guessing its height
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => el.style.setProperty('--bar-h', `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [touch, setTouch] = useState(false);
  /** relation types currently turned off (name, not index: survives data reloads) */
  const [off, setOff] = useState<Set<string>>(new Set());
  const [listView, setListView] = useState(false);

  // all drawing state is kept in refs: no need for a React re-render every frame
  const cam = useRef({ x: 0, y: 0, k: 1, rot: 0 });
  const fitK = useRef(1);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  /**
   * The sky is drawn under the intro copy (top left) and the footer controls (bottom left). `ox/oy` shift the
   * centre of the sky into the free area (eased towards `tx/ty`), and `boxes` are the copy's rectangles,
   * which labels never land on (UX-19).
   */
  const free = useRef({ ox: 0, oy: 0, tx: 0, ty: 0, boxes: [] as Array<[number, number, number, number]> });
  const measureRef = useRef<() => void>(() => {});
  const introRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const selRef = useRef<number | null>(null);
  const hovRef = useRef<number | null>(null);
  const dirty = useRef(true);
  const tween = useRef<{ t0: number; from: typeof cam.current; to: typeof cam.current } | null>(null);
  const pointerIn = useRef(false);
  // the sky only starts turning again this long after the last interaction (ms timestamp), then eases in
  const turnAfter = useRef(0);
  const RESUME_DELAY_MS = 2500;
  const RESUME_EASE_MS = 1200;
  const offRef = useRef(off);
  /** 1 = this dot has no line passing the filter, so it is dimmed */
  const dimRef = useRef<Uint8Array>(new Uint8Array(0));
  // titles the signed-in viewer has watched (1/0 per node) and whether to dim them
  const watchedRef = useRef<Uint8Array>(new Uint8Array(0));
  const dimSeenRef = useRef(false);
  const [dimSeen, setDimSeen] = useState(false);
  const groupsRef = useRef<Array<{ x: number; y: number; label: string }>>([]);

  const { nodes, edges, rels } = data;

  const nb = useMemo(() => {
    const list: Array<Array<{ other: number; rel: number; edge: number; srcIsMe: boolean; pending: boolean; kind: string | null }>> = nodes.map(() => []);
    edges.forEach((e, i) => {
      const pending = e[4] === 1;
      const kind = e[5] ?? null;
      list[e[0]].push({ other: e[1], rel: e[2], edge: i, srcIsMe: e[3] === 1, pending, kind });
      list[e[1]].push({ other: e[0], rel: e[2], edge: i, srcIsMe: e[3] !== 1, pending, kind });
    });
    return list;
  }, [nodes, edges]);

  const indexByKey = useMemo(() => new Map(nodes.map((n, i) => [`${n[1]}:${n[0]}`, i])), [nodes]);

  /**
   * Clusters from label propagation (7th column of each dot). Its name is taken from
   * the title with the most connections in that cluster — honest, not made up.
   */
  const groups = useMemo(() => {
    const by = new Map<number, { n: number; x: number; y: number; best: number; items: number[] }>();
    nodes.forEach((n, i) => {
      let o = by.get(n[6]);
      if (!o) by.set(n[6], (o = { n: 0, x: 0, y: 0, best: i, items: [] }));
      o.n++;
      o.x += n[7];
      o.y += n[8];
      o.items.push(i);
      if (n[5] > nodes[o.best][5]) o.best = i;
    });
    return [...by.values()]
      .sort((a, b) => b.n - a.n)
      .map((o) => ({ x: o.x / o.n, y: o.y / o.n, label: nodes[o.best][2], n: o.n, items: o.items }));
  }, [nodes]);

  // what is used when drawing: only big clusters, at most 12 names
  useEffect(() => {
    groupsRef.current = groups.filter((g) => g.n >= 6).slice(0, 12).map(({ x, y, label }) => ({ x, y, label }));
    requestDraw();
  }, [groups]);

  // watched titles get a ring (and can be dimmed to see what is left)
  useEffect(() => {
    const w = new Uint8Array(nodes.length);
    nodes.forEach((n, i) => {
      if (viewer.isWatched(n[1], n[0])) w[i] = 1;
    });
    watchedRef.current = w;
    dimSeenRef.current = dimSeen && viewer.status === 'in';
    requestDraw();
  }, [nodes, viewer, dimSeen]);

  // filter: dots whose lines are all turned off are dimmed too
  useEffect(() => {
    offRef.current = off;
    const d = new Uint8Array(nodes.length);
    if (off.size) {
      d.fill(1);
      for (const e of edges) {
        if (off.has(rels[e[2]])) continue;
        d[e[0]] = 0;
        d[e[1]] = 0;
      }
    }
    dimRef.current = d;
    requestDraw();
  }, [off, nodes, edges, rels]);

  const toggleRel = (name: string) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  /**
   * ONE_DOMAIN (Uli M4 + Dimas C2.3): Catalog chip behaviour. "All" first; tapping a type from All shows only that
   * type, further taps add or remove types, and the last one removed (or every type picked) goes back to All.
   * The drawing still reads `off` (the types not shown).
   */
  const showOnly = (name: string) =>
    setOff((prev) => {
      if (prev.size === 0) return new Set(rels.filter((r) => r !== name));
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next.size >= rels.length ? new Set() : next;
    });

  const requestDraw = () => {
    dirty.current = true;
  };

  const select = useCallback((i: number | null) => {
    selRef.current = i;
    setSelected(i);
    turnAfter.current = performance.now() + RESUME_DELAY_MS;
    requestDraw();
  }, []);

  const flyTo = useCallback((i: number, zoom?: number) => {
    const n = nodes[i];
    const k = zoom ?? Math.max(cam.current.k, fitK.current * 3.2);
    // the camera lives in the already-rotated space: compute dot positions with the current rotation
    const c = Math.cos(cam.current.rot);
    const sn = Math.sin(cam.current.rot);
    const to = { x: n[7] * c - n[8] * sn, y: n[7] * sn + n[8] * c, k, rot: cam.current.rot };
    tween.current = { t0: performance.now(), from: { ...cam.current }, to };
    requestDraw();
  }, [nodes]);

  const reset = useCallback(() => {
    tween.current = { t0: performance.now(), from: { ...cam.current }, to: { x: 0, y: 0, k: fitK.current, rot: cam.current.rot } };
    select(null);
  }, [select]);

  /** v2 zoom buttons: same limits as the wheel (fit × 0.7 … fit × 16), around the current centre */
  const zoomBy = useCallback((factor: number) => {
    const k = Math.max(fitK.current * 0.7, Math.min(fitK.current * 16, cam.current.k * factor));
    tween.current = { t0: performance.now(), from: { ...cam.current }, to: { ...cam.current, k } };
    turnAfter.current = performance.now() + RESUME_DELAY_MS;
    requestDraw();
  }, []);

  /** v2 phones: the panel is a sheet, peeking when a title is picked */
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => setSheetOpen(false), [selected]);

  // ── canvas setup, loop & input
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas || !input) return;
    const ctx = canvas.getContext('2d')!;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const font = getComputedStyle(wrap).fontFamily;
    setTouch(window.matchMedia('(pointer: coarse)').matches);

    /** where the copy sits, and so where the free sky is. Returns the size (px) the whole sky should fit in. */
    const measure = () => {
      const { w, h } = size.current;
      const wr = wrap.getBoundingClientRect();
      const boxes: Array<[number, number, number, number]> = [];
      for (const el of [introRef.current, footRef.current]) {
        if (!el || el.offsetParent === null) continue; // hidden (phones, while a title is selected)
        // the children, not the box: empty width next to a short line should not block labels
        for (const c of Array.from(el.children)) {
          const r = c.getBoundingClientRect();
          if (r.width && r.height) boxes.push([r.left - wr.left - 8, r.top - wr.top - 6, r.right - wr.left + 8, r.bottom - wr.top + 6]);
        }
      }
      let tx = 0;
      let ty = 0;
      let fitSize = Math.min(w, h);
      const ir = introRef.current?.offsetParent ? introRef.current.getBoundingClientRect() : null;
      const fr = footRef.current?.offsetParent ? footRef.current.getBoundingClientRect() : null;
      // stacked = copy above the sky and controls below it (phones, tablets, any portrait screen)
      const stacked = !(w >= 900 && w > h);
      if (stacked) wrap.dataset.stack = '';
      else delete wrap.dataset.stack;
      if (stacked) {
        // the copy and the controls sit on a scrim the full width of the stage (referensi.css), so labels
        // keep out of those whole bands, not only out of the text lines
        if (ir) boxes.push([0, 0, w, ir.bottom - wr.top + 8]);
        if (fr) boxes.push([0, fr.top - wr.top - 8, w, h]);
      }
      free.current.boxes = boxes;
      if (selRef.current === null && ir) {
        if (!stacked) {
          // wide: the copy is a column on the left, so the sky centres in the space to its right
          const left = ir.right - wr.left + 24;
          tx = left / 2;
          fitSize = Math.min(w - left, h);
        } else {
          // stacked: the sky centres in the band between the copy and the controls and is sized to it, so
          // its dense core is not drawn under the text (Arka D2). The core is about two thirds of the fit
          // size, so 1.5x the band keeps it inside; the thin outskirts run under the scrims, panning brings
          // them out.
          const top = ir.bottom - wr.top;
          const bottom = fr ? wr.bottom - fr.top : 0;
          ty = (top - bottom) / 2;
          const band = h - top - bottom;
          fitSize = Math.min(w, Math.max(band * 1.5, 300));
        }
      }
      free.current.tx = tx;
      free.current.ty = ty;
      return fitSize;
    };
    measureRef.current = () => {
      // the fit follows the free area (it changes once the copy has settled or wraps differently); a camera
      // still at the old fit zooms along, one the visitor has moved keeps its zoom
      const k = measure() / 2150;
      if (Math.abs(cam.current.k - fitK.current) < 1e-6 && !tween.current) cam.current.k = k;
      fitK.current = k;
      requestDraw();
    };

    const resize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      size.current = { w, h, dpr };
      const first = fitK.current === 1 && cam.current.k === 1;
      fitK.current = measure() / 2150;
      if (first) {
        cam.current = { x: 0, y: 0, k: fitK.current, rot: 0 };
        // start centred in the free area instead of sliding there
        free.current.ox = free.current.tx;
        free.current.oy = free.current.ty;
      }
      requestDraw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    // the copy fades and slides in; measure again once it has settled
    const settleTimer = window.setTimeout(() => measureRef.current(), 1200);

    // screen point the camera looks at: the middle of the free sky, not of the canvas
    const cx = () => size.current.w / 2 + free.current.ox;
    const cy = () => size.current.h / 2 + free.current.oy;
    /** shorten a label to maxW px with an ellipsis (ctx.font must already be set) */
    const fitText = (text: string, maxW: number) => {
      if (ctx.measureText(text).width <= maxW) return text;
      let lo = 0;
      let hi = text.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(text.slice(0, mid).trimEnd() + '…').width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return text.slice(0, lo).trimEnd() + '…';
    };
    const overCopy = (b: [number, number, number, number]) =>
      free.current.boxes.some((p) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1]);
    /** a rounded plate in the sky colour behind a label: readable over the dense core, unlike a thin halo */
    const plate = (b: [number, number, number, number], alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = BG;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(b[0], b[1], b[2] - b[0], b[3] - b[1], 4);
      else ctx.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      ctx.fill();
      ctx.restore();
    };

    const toScreen = (wx: number, wy: number): [number, number] => {
      const c = Math.cos(cam.current.rot);
      const sn = Math.sin(cam.current.rot);
      const rx = wx * c - wy * sn;
      const ry = wx * sn + wy * c;
      return [
        (rx - cam.current.x) * cam.current.k + cx(),
        (ry - cam.current.y) * cam.current.k + cy(),
      ];
    };
    const toWorld = (sx: number, sy: number): [number, number] => [
      (sx - cx()) / cam.current.k + cam.current.x,
      (sy - cy()) / cam.current.k + cam.current.y,
    ];
    const screenR = (deg: number) => radiusOf(deg) * Math.max(0.75, Math.min(2.4, Math.sqrt(cam.current.k * 1.4)));

    const hitTest = (sx: number, sy: number): number | null => {
      let best: number | null = null;
      let bestD = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        const [px, py] = toScreen(nodes[i][7], nodes[i][8]);
        const d = Math.hypot(px - sx, py - sy);
        const r = screenR(nodes[i][5]) + 7;
        if (d < r && d < bestD) {
          best = i;
          bestD = d;
        }
      }
      return best;
    };

    // ── draw
    const draw = () => {
      const { w, h, dpr } = size.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);

      const sel = selRef.current;
      const hov = hovRef.current;
      const focus = sel ?? hov;
      const k = cam.current.k;
      const near = new Set<number>();
      if (focus !== null) {
        near.add(focus);
        nb[focus].forEach((x) => near.add(x.other));
      }

      // regular lines
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(122,136,170,${focus !== null ? 0.06 : Math.min(0.28, 0.1 + k * 0.5)})`;
      ctx.beginPath();
      for (const e of edges) {
        if (e[4] === 1) continue; // connections awaiting review are drawn separately (dashed)
        if (offRef.current.has(rels[e[2]])) continue;
        if (focus !== null && (e[0] === focus || e[1] === focus)) continue;
        const [x1, y1] = toScreen(nodes[e[0]][7], nodes[e[0]][8]);
        const [x2, y2] = toScreen(nodes[e[1]][7], nodes[e[1]][8]);
        if ((x1 < -50 && x2 < -50) || (x1 > w + 50 && x2 > w + 50) || (y1 < -50 && y2 < -50) || (y1 > h + 50 && y2 > h + 50)) continue;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();

      // admin preview: connections awaiting review, dashed orange
      if (edges.some((e) => e[4] === 1)) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = `rgba(255,82,0,${focus !== null ? 0.25 : 0.7})`;
        ctx.beginPath();
        for (const e of edges) {
          if (e[4] !== 1) continue;
          if (offRef.current.has(rels[e[2]])) continue;
          if (focus !== null && (e[0] === focus || e[1] === focus)) continue;
          const [x1, y1] = toScreen(nodes[e[0]][7], nodes[e[0]][8]);
          const [x2, y2] = toScreen(nodes[e[1]][7], nodes[e[1]][8]);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
        ctx.stroke();
        ctx.restore();
      }

      // lines belonging to the selected / highlighted dot, colored per relation type
      if (focus !== null) {
        ctx.lineWidth = 1.7;
        for (const x of nb[focus]) {
          if (offRef.current.has(rels[x.rel])) continue;
          ctx.strokeStyle = REL_COLOR[rels[x.rel]] ?? '#888';
          ctx.globalAlpha = sel !== null ? 0.9 : 0.65;
          ctx.setLineDash(x.pending ? [5, 5] : []);
          const [x1, y1] = toScreen(nodes[focus][7], nodes[focus][8]);
          const [x2, y2] = toScreen(nodes[x.other][7], nodes[x.other][8]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      const groupAlpha = focus !== null ? 0 : Math.max(0, Math.min(1, (fitK.current * 2.4 - k) / (fitK.current * 1.5)));

      // dots
      for (let i = 0; i < nodes.length; i++) {
        const [x, y] = toScreen(nodes[i][7], nodes[i][8]);
        if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
        const seen = watchedRef.current[i] === 1;
        const dim = (focus !== null && !near.has(i)) || dimRef.current[i] === 1 || (seen && dimSeenRef.current);
        ctx.globalAlpha = dim ? 0.16 : 1;
        ctx.fillStyle = PALETTE[nodes[i][6] % PALETTE.length];
        ctx.beginPath();
        const r = screenR(nodes[i][5]);
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        if (seen) {
          // watched: an orange ring around the dot
          ctx.strokeStyle = '#ff5200';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(x, y, r + 2.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      if (focus !== null) {
        const [x, y] = toScreen(nodes[focus][7], nodes[focus][8]);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, screenR(nodes[focus][5]) + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // cluster names: appear when zooming out, disappear when zooming in (opposite of title labels).
      // Drawn after the dots, on a plate, so no dot crosses them (Arka D2).
      if (groupAlpha > 0.03) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.round(14 + 4 * groupAlpha)}px ${font}`;
        // names that overlap each other, the copy, or the edge are skipped (greedy), same as title labels
        const taken: Array<[number, number, number, number]> = [];
        for (const g of groupsRef.current) {
          const [x, y] = toScreen(g.x, g.y);
          const label = fitText(g.label, Math.min(220, w - 32));
          const tw = ctx.measureText(label).width;
          if (x - tw / 2 < 12 || x + tw / 2 > w - 12 || y < 20 || y > h - 20) continue;
          const box: [number, number, number, number] = [x - tw / 2 - 6, y - 12, x + tw / 2 + 6, y + 12];
          if (taken.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
          if (overCopy(box)) continue;
          taken.push(box);
          // a plate in the sky colour, then near-white text: readable over coloured dots
          plate(box, 0.86 * groupAlpha);
          ctx.globalAlpha = 0.92 * groupAlpha;
          ctx.fillStyle = '#fff';
          ctx.fillText(label, x, y);
        }
        ctx.restore();
      }

      // labels (greedy, no overlap).
      // While cluster names are showing, title labels are held back — otherwise
      // both pile up on the same dot.
      const degreeCut = k < fitK.current * 1.4 ? 9 : k < fitK.current * 2.5 ? 5 : k < fitK.current * 5 ? 3 : 1;
      const cands: number[] = [];
      if (focus !== null) {
        cands.push(focus);
        near.forEach((i) => i !== focus && cands.push(i));
      } else if (groupAlpha > 0.15) {
        // the leading cluster name
      } else {
        for (let i = 0; i < nodes.length; i++) if (nodes[i][5] >= degreeCut) cands.push(i);
        cands.sort((a, b) => nodes[b][5] - nodes[a][5]);
      }
      ctx.font = `600 12px ${font}`;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const placed: Array<[number, number, number, number]> = [];
      for (const i of cands) {
        const [x, y] = toScreen(nodes[i][7], nodes[i][8]);
        if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
        const r = screenR(nodes[i][5]);
        // long titles are cut with an ellipsis; a label that would run off the right edge goes on the
        // left of its dot, and is cut to the room there is if it still does not fit
        let label = fitText(nodes[i][2], 180);
        let tw = ctx.measureText(label).width;
        let lx = x + r + 6;
        if (lx + tw > w - 8) {
          if (x - r - 6 - tw >= 8) lx = x - r - 6 - tw;
          else {
            label = fitText(label, Math.max(0, w - 8 - lx));
            tw = ctx.measureText(label).width;
          }
        }
        if (!label || label === '…') continue;
        const box: [number, number, number, number] = [lx - 4, y - 9, lx + tw + 4, y + 9];
        if (i !== focus && placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
        if (i !== focus && overCopy(box)) continue;
        placed.push(box);
        plate(box, 0.82);
        ctx.fillStyle = i === focus ? '#fff' : '#e3e6ee';
        ctx.fillText(label, lx, y);
      }
    };

    let raf = 0;
    let lastT = performance.now();
    const loop = () => {
      const now = performance.now();
      const dt = Math.min((now - lastT) / 1000, 0.1);
      lastT = now;
      // the sky rotates slowly; stops when something is selected, the cursor is over it, or it is flying.
      // After any interaction it waits RESUME_DELAY_MS, then speeds up over RESUME_EASE_MS (no sudden jerk).
      if (selRef.current !== null || pointerIn.current || tween.current) turnAfter.current = Math.max(turnAfter.current, now + RESUME_DELAY_MS);
      if (!reducedMotion && selRef.current === null && !pointerIn.current && !tween.current && now >= turnAfter.current) {
        const ease = Math.min(1, (now - turnAfter.current) / RESUME_EASE_MS);
        cam.current.rot += dt * 0.028 * ease;
        dirty.current = true;
      }
      if (tween.current) {
        const tw = tween.current;
        const p = Math.min(1, (performance.now() - tw.t0) / 700);
        const e = 1 - Math.pow(1 - p, 3);
        cam.current = {
          x: tw.from.x + (tw.to.x - tw.from.x) * e,
          y: tw.from.y + (tw.to.y - tw.from.y) * e,
          k: tw.from.k * Math.pow(tw.to.k / tw.from.k, e),
          rot: cam.current.rot,
        };
        dirty.current = true;
        if (p >= 1) tween.current = null;
      }
      // ease the sky's centre towards the free area (it moves when a title is selected or the copy resizes)
      const f = free.current;
      if (Math.abs(f.tx - f.ox) > 0.5 || Math.abs(f.ty - f.oy) > 0.5) {
        const a = reducedMotion ? 1 : 0.12;
        f.ox += (f.tx - f.ox) * a;
        f.oy += (f.ty - f.oy) * a;
        dirty.current = true;
      }
      if (dirty.current) {
        dirty.current = false;
        draw();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // ── input
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinchDist = 0;

    const rect = () => canvas.getBoundingClientRect();
    const zoomAt = (sx: number, sy: number, factor: number) => {
      const [wx, wy] = toWorld(sx, sy);
      const k = Math.max(fitK.current * 0.7, Math.min(fitK.current * 16, cam.current.k * factor));
      cam.current.k = k;
      // keep the dot under the cursor in place
      cam.current.x = wx - (sx - cx()) / k;
      cam.current.y = wy - (sy - cy()) / k;
      tween.current = null;
      requestDraw();
    };

    const onDown = (e: PointerEvent) => {
      pointerIn.current = true;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      tween.current = null;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
      canvas.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      const r = rect();
      const p = pointers.get(e.pointerId);
      if (!p) {
        // hover
        const hit = hitTest(e.clientX - r.left, e.clientY - r.top);
        if (hit !== hovRef.current) {
          hovRef.current = hit;
          canvas.style.cursor = hit !== null ? 'pointer' : 'grab';
          requestDraw();
        }
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 1) {
        cam.current.x -= dx / cam.current.k;
        cam.current.y -= dy / cam.current.k;
        requestDraw();
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinchDist);
        pinchDist = d;
      }
    };
    const onUp = (e: PointerEvent) => {
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      canvas.style.cursor = hovRef.current !== null ? 'pointer' : 'grab';
      if (e.pointerType === 'touch') pointerIn.current = false;
      if (wasSingle && moved < 6) {
        const r = rect();
        const hit = hitTest(e.clientX - r.left, e.clientY - r.top);
        select(hit);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = rect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0016));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') select(null);
    };
    const onEnter = () => {
      pointerIn.current = true;
    };
    const onLeave = () => {
      pointerIn.current = false;
      if (hovRef.current !== null) {
        hovRef.current = null;
        requestDraw();
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('pointerenter', onEnter);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    canvas.style.cursor = 'grab';

    // ?select=movie:62 for a direct link to one title
    const want = new URLSearchParams(window.location.search).get('select');
    if (want && indexByKey.has(want)) {
      const i = indexByKey.get(want)!;
      selRef.current = i;
      setSelected(i);
      cam.current = { x: nodes[i][7], y: nodes[i][8], k: fitK.current * 3.2, rot: 0 };
    }

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerenter', onEnter);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // the copy changes size when a title is selected, filters change or the viewer signs in: measure again
  useEffect(() => {
    const id = requestAnimationFrame(() => measureRef.current());
    return () => cancelAnimationFrame(id);
  }, [selected, listView, off, viewer.status, input]);

  const node = selected !== null ? nodes[selected] : null;
  const neighbours = useMemo(() => {
    if (selected === null) return [];
    return [...nb[selected]].sort(
      (a, b) =>
        PRIORITY.indexOf(rels[a.rel]) - PRIORITY.indexOf(rels[b.rel]) || nodes[b.other][5] - nodes[a.other][5]
    );
  }, [selected, nb, rels, nodes]);

  const SHOWN = 10;
  const open = (i: number) => {
    select(i);
    flyTo(i);
  };

  if (v2) {
    const allOff = !!input && rels.length > 0 && off.size >= rels.length;
    const film = node ? `${node[1]}:${node[0]}` : undefined;
    const sagaId = film ? data.sagas?.[film] : undefined;
    const perType = (() => {
      const m = new Map<string, number>();
      for (const x of neighbours) m.set(rels[x.rel], (m.get(rels[x.rel]) ?? 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1] || PRIORITY.indexOf(a[0]) - PRIORITY.indexOf(b[0]));
    })();
    const meta = node
      ? [node[3], node[1] === 'tv' ? t('tl.series') : t('rx.movie'), t(node[5] === 1 ? 'galaxy.connection' : 'galaxy.connections', { n: node[5] })]
          .filter(Boolean)
          .join(' · ')
      : '';
    const mapLink = node ? portalPath(`/${node[1]}/${node[0]}`) || '/' : '/';
    const orderLink = sagaId ? `${portalPath(`/timeline/${sagaId}`) || `/timeline/${sagaId}`}?film=${film}` : null;

    const filtered = off.size > 0;
    const sky = (
      <div
        ref={wrapRef}
        className="ref-galaxy rx-galaxy"
        data-sel={selected !== null ? '' : undefined}
        data-list={listView ? '' : undefined}
        data-sheet={sheetOpen ? 'open' : 'peek'}
      >
        <canvas ref={canvasRef} aria-label={t('galaxy.sub')} className={input ? 'is-ready' : undefined} hidden={listView} />
        {!input && <p className="rx-gx-loading" role="status">{t('galaxy.loading')}</p>}

        <div className="rx-gx-top" ref={introRef}>
          {!one && <h1 className="rx-sr">{t('hub.explore.galaxy.name')}</h1>}
          {!one && <ExploreLens current="galaxy" />}
          <div className="rx-gx-fly">
            <SearchBox
              variant="v2"
              placeholder={t('galaxy.search')}
              onPick={(r) => {
                const i = indexByKey.get(`${r.mediaType}:${r.tmdbId}`);
                if (i === undefined) return false; // title without a map: open its page
                open(i);
                return true;
              }}
            />
          </div>
          {input && rels.length > 0 && one && (
            <div className="chips rx-gx-chips1" role="group" aria-label={t('galaxy.filter')}>
              <button type="button" className="chip" aria-pressed={!filtered} aria-label={t('rx.gx.allLabel')} onClick={() => setOff(new Set())}>
                {t('rx.gx.all')}
              </button>
              {rels.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="chip"
                  aria-pressed={filtered && !off.has(r)}
                  data-off={filtered && off.has(r) ? '' : undefined}
                  onClick={() => showOnly(r)}
                >
                  <span className="chip-dot" style={{ '--c': REL_VAR[r] } as React.CSSProperties} aria-hidden="true" />
                  {t(`how.${r}.name`)}
                </button>
              ))}
            </div>
          )}
          {input && rels.length > 0 && !one && (
            <div className="rx-gx-chips" role="group" aria-label={t('galaxy.filter')}>
              {rels.map((r) => (
                <button key={r} type="button" aria-pressed={!off.has(r)} onClick={() => toggleRel(r)}>
                  <span className="rx-dot" style={{ '--c': REL_VAR[r] } as React.CSSProperties} aria-hidden="true" />
                  {t(`how.${r}.name`)}
                </button>
              ))}
            </div>
          )}
        </div>

        {allOff && (
          <div className="rx-gx-empty" role="status">
            <h2 className="rx-gx-empty-h">{t('rx.gx.allOff')}</h2>
            <p>{node ? t('rx.gx.allOffSel', { title: node[2] }) : t('rx.gx.allOffNone')}</p>
            <button type="button" className={quiet} onClick={() => setOff(new Set())}>
              {t('rx.gx.allOn')}
            </button>
          </div>
        )}

        <div className="rx-gx-foot" ref={footRef}>
          <p className="rx-gx-hint">{touch ? t('rx.gx.hintTouch') : t('rx.gx.hint')}</p>
          <div className="rx-gx-zoom">
            <button type="button" className={one ? 'btn btn--icon' : 'rx-btn'} onClick={() => zoomBy(1 / 1.4)} aria-label={t('tl.zoomOut')}>
              <Minus aria-hidden="true" />
            </button>
            <button type="button" className={one ? 'btn btn--icon' : 'rx-btn'} onClick={() => zoomBy(1.4)} aria-label={t('tl.zoomIn')}>
              <Plus aria-hidden="true" />
            </button>
            <button type="button" className={one ? 'btn btn--secondary' : 'rx-btn'} onClick={reset} aria-label={t('galaxy.reset')}>
              {t('rx.tl.fit')}
            </button>
            {input && <span className="rx-gx-count">{t('rx.gx.count', { n: nodes.length.toLocaleString(), m: edges.length.toLocaleString() })}</span>}
          </div>
          <div className="rx-gx-extra">
            {data.canPreview && onPreview && (
              <label>
                <input type="checkbox" checked={!!data.preview} onChange={(e) => onPreview(e.target.checked)} />
                {data.preview
                  ? t('galaxy.previewOn', { n: edges.filter((e) => e[4] === 1).length })
                  : t('galaxy.preview', { n: data.pendingCount ?? 0 })}
              </label>
            )}
            {viewer.status === 'in' && (
              <label>
                <input type="checkbox" checked={dimSeen} onChange={(e) => setDimSeen(e.target.checked)} />
                {t('galaxy.dimSeen')}
              </label>
            )}
            {/* the text alternative to the canvas stays reachable */}
            <button type="button" className={one ? 'btn btn--quiet rx-gx-link1' : 'rx-gx-link'} onClick={() => setListView((v) => !v)}>
              {t(listView ? 'galaxy.viewSky' : 'galaxy.viewList')}
            </button>
          </div>
        </div>

        {listView && input && (
          <div className="ref-galaxy-text rx-gx-text" aria-label={t('galaxy.viewList')}>
            <p className="ref-galaxy-text-intro">{t('galaxy.listIntro')}</p>
            {groups
              .filter((g) => g.n >= 2)
              .map((g) => (
                <section key={g.label + g.n}>
                  <h2>
                    {g.label} <small>{t('galaxy.group', { n: g.n })}</small>
                  </h2>
                  <ul>
                    {g.items
                      .slice()
                      .sort((a, b) => nodes[b][5] - nodes[a][5] || nodes[a][2].localeCompare(nodes[b][2]))
                      .map((i) => (
                        <li key={`${nodes[i][1]}:${nodes[i][0]}`}>
                          <a href={portalPath(`/${nodes[i][1]}/${nodes[i][0]}`) || '/'}>{nodes[i][2]}</a>
                          <small>{t(nodes[i][5] === 1 ? 'galaxy.connection' : 'galaxy.connections', { n: nodes[i][5] })}</small>
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
          </div>
        )}

        {node && selected !== null && (
          <aside className="rx-gx-panel" aria-live="polite" aria-label={t('rx.tl.selected')}>
            <button
              type="button"
              className="rx-gx-handle"
              aria-expanded={sheetOpen}
              aria-label={sheetOpen ? t('rx.gx.less') : t('rx.gx.more')}
              onClick={() => setSheetOpen((o) => !o)}
            >
              <span aria-hidden="true" />
            </button>
            <button type="button" className="rx-gx-close" onClick={() => select(null)} aria-label={t('galaxy.close')}>
              <X aria-hidden="true" />
            </button>
            <p className="rx-spanel-kicker rx-gx-kicker">{t('rx.tl.selected')}</p>
            <div className="rx-gx-head">
              <span className="rx-spanel-poster rx-gx-poster">
                {node[4] && config?.jellyfinUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={posterUrl(node[4], config.jellyfinUrl, 160)} alt="" draggable={false} />
                )}
              </span>
              <div className="rx-gx-titles">
                <h2 className="rx-spanel-title">{node[2]}</h2>
                <p className="rx-spanel-meta">{meta}</p>
                {viewer.isWatched(node[1], node[0]) && (
                  <p className="rx-spanel-meta">
                    <span aria-hidden="true">✓</span> {t('viewer.watched')}
                  </p>
                )}
              </div>
              <a className={`${goBtn} rx-gx-peekgo`} href={mapLink}>
                {t('rx.gx.openMap')}
                <ArrowRight aria-hidden="true" />
              </a>
            </div>
            <ul className="rx-gx-types">
              {perType.map(([r, n]) => (
                <li key={r} data-off={off.has(r) ? '' : undefined}>
                  <span className="rx-dot" style={{ '--c': REL_VAR[r] } as React.CSSProperties} aria-hidden="true" />
                  <span>{t(`how.${r}.name`)}</span>
                  <span className="rx-gx-types-n">{n}</span>
                </li>
              ))}
            </ul>
            <div className="rx-spanel-actions rx-gx-actions">
              <a className={goBtn} href={mapLink}>
                {t('rx.gx.openMap')}
                <ArrowRight aria-hidden="true" />
              </a>
              {orderLink && (
                <a className={quiet} href={orderLink}>
                  {t('hub.explore.order.name')}
                  {one && <ArrowRight aria-hidden="true" />}
                </a>
              )}
            </div>
          </aside>
        )}
      </div>
    );
    if (!one) return sky;
    // ONE_DOMAIN (round 2, C4 + owner decision 2): a slim header, the title at the heading step and the lens in the
    // same spot as on the other Explore pages; the sky keeps the rest of the screen (--bar-h is measured from the
    // sky's own top, so it includes this row)
    return (
      <>
        <header className="rx-gxh">
          <h1 className="t-heading rx-gxh-title">{t('hub.explore.galaxy.name')}</h1>
          <ExploreLens current="galaxy" />
        </header>
        {sky}
      </>
    );
  }

  return (
    <div ref={wrapRef} className="ref-galaxy" data-sel={selected !== null ? '' : undefined} data-list={listView ? '' : undefined}>
      <canvas ref={canvasRef} aria-label={t('galaxy.h1')} className={input ? 'is-ready' : undefined} hidden={listView} />

      <div className="ref-galaxy-intro" ref={introRef}>
        <h1 className="ref-display">
          <span className="ref-line"><span>{t('galaxy.h1')}</span></span>
        </h1>
        <p>{t('galaxy.sub')}</p>
        <div className="ref-galaxy-search">
          <SearchBox
            variant="compact"
            placeholder={t('galaxy.search')}
            onPick={(r) => {
              const i = indexByKey.get(`${r.mediaType}:${r.tmdbId}`);
              if (i === undefined) return false; // title without a map: open its page
              open(i);
              return true;
            }}
          />
        </div>
      </div>

      <div className="ref-galaxy-foot" ref={footRef}>
        {input && rels.length > 0 && (
          <div className="ref-galaxy-rels" role="group" aria-label={t('galaxy.filter')}>
            {rels.map((r) => (
              <button key={r} type="button" aria-pressed={!off.has(r)} onClick={() => toggleRel(r)}>
                <span className="ref-mark" style={{ '--c': REL_VAR[r] } as React.CSSProperties} />
                {t(`how.${r}.name`)}
              </button>
            ))}
            {off.size > 0 && (
              <button type="button" className="ref-galaxy-rels-all" onClick={() => setOff(new Set())}>
                {t('galaxy.allRels')}
              </button>
            )}
          </div>
        )}
        <p>{input ? t('galaxy.count', { n: nodes.length, m: edges.length }) : t('galaxy.loading')}</p>
        {data.canPreview && onPreview && (
          <label className="ref-galaxy-preview">
            <input type="checkbox" checked={!!data.preview} onChange={(e) => onPreview(e.target.checked)} />
            {data.preview
              ? t('galaxy.previewOn', { n: edges.filter((e) => e[4] === 1).length })
              : t('galaxy.preview', { n: data.pendingCount ?? 0 })}
          </label>
        )}
        {viewer.status === 'in' && (
          <label className="ref-galaxy-preview">
            <input type="checkbox" checked={dimSeen} onChange={(e) => setDimSeen(e.target.checked)} />
            {t('galaxy.dimSeen')}
          </label>
        )}
        <p>{touch ? t('galaxy.hintTouch') : t('galaxy.hint')} {t('galaxy.size')}</p>
        <p className="ref-galaxy-acts">
          <button type="button" onClick={reset}>{t('galaxy.reset')}</button>
          <button type="button" onClick={() => setListView((v) => !v)}>
            {t(listView ? 'galaxy.viewSky' : 'galaxy.viewList')}
          </button>
        </p>
      </div>

      {listView && input && (
        <div className="ref-galaxy-text" aria-label={t('galaxy.viewList')}>
          <p className="ref-galaxy-text-intro">{t('galaxy.listIntro')}</p>
          {groups
            .filter((g) => g.n >= 2)
            .map((g) => (
              <section key={g.label + g.n}>
                <h2>
                  {g.label} <small>{t('galaxy.group', { n: g.n })}</small>
                </h2>
                <ul>
                  {g.items
                    .slice()
                    .sort((a, b) => nodes[b][5] - nodes[a][5] || nodes[a][2].localeCompare(nodes[b][2]))
                    .map((i) => (
                      <li key={`${nodes[i][1]}:${nodes[i][0]}`}>
                        <a href={portalPath(`/${nodes[i][1]}/${nodes[i][0]}`) || '/'}>{nodes[i][2]}</a>
                        <small>{t(nodes[i][5] === 1 ? 'galaxy.connection' : 'galaxy.connections', { n: nodes[i][5] })}</small>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
        </div>
      )}

      {node && selected !== null && (
        <aside className="ref-galaxy-panel" aria-live="polite">
          <button type="button" className="ref-galaxy-close" onClick={() => select(null)} aria-label={t('galaxy.close')}>
            ×
          </button>
          <div className="ref-galaxy-head">
            <span className="ref-frame">
              {node[4] && config?.jellyfinUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={posterUrl(node[4], config.jellyfinUrl, 240)} alt={node[2]} draggable={false} />
              )}
            </span>
            <div>
              <h2>{node[2]}</h2>
              <p>
                {node[3] ? `${node[3]} · ` : ''}
                {t(node[5] === 1 ? 'galaxy.connection' : 'galaxy.connections', { n: node[5] })}
              </p>
              {viewer.isWatched(node[1], node[0]) && (
                <p className="ref-seen-tag">
                  <span aria-hidden="true">✓</span> {t('viewer.watched')}
                </p>
              )}
            </div>
          </div>

          <div className="ref-galaxy-actions">
            {node[4] && config?.jellyfinUrl && (
              <WatchButton href={watchUrl(node[4], config.jellyfinUrl, config.jellyfinServerId)} item={node[4]}>
                {t('detail.watch')}
              </WatchButton>
            )}
            <LensSwitch
              current="galaxy"
              mediaType={node[1]}
              tmdbId={node[0]}
              sagaId={data.sagas?.[`${node[1]}:${node[0]}`]}
            />
          </div>

          <ul className="ref-galaxy-list">
            {neighbours.slice(0, SHOWN).map((x) => (
              <li key={x.edge}>
                <button type="button" onClick={() => open(x.other)}>
                  <span className="ref-mark" style={{ '--c': REL_VAR[rels[x.rel]] } as React.CSSProperties} />
                  <b>{nodes[x.other][2]}</b>
                  <small>{rel(rels[x.rel], x.srcIsMe ? 'out' : 'in', x.kind)}</small>
                  {x.pending && <em className="ref-galaxy-wait">{t('galaxy.waiting')}</em>}
                </button>
              </li>
            ))}
          </ul>
          {neighbours.length > SHOWN && <p className="ref-galaxy-more">{t('galaxy.more', { n: neighbours.length - SHOWN })}</p>}

        </aside>
      )}
    </div>
  );
}
