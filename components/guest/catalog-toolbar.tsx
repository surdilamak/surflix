/**
 * Catalog toolbar v3 (Figma 143:4185, spec .planning/design/ia-v3-frames/CATALOG-TOOLBAR.md).
 *
 * >=768: one row. Type segmented (All / Films / Series) · Genre ▾ · Year ▾ · Sort ▾ on the right.
 *        Chips under it for Genre and Year only (the segmented already shows Type, Kirana's ruling).
 * <768:  "Filters (n)" + Sort ▾ on the right; chips for Type, Genre and Year, wrapping; the Filters
 *        bottom sheet holds Type, Genre and Year with Reset and "Show N titles".
 * Both layouts are in the DOM and switched by CSS, so server and client render the same markup.
 *
 * The sheet works on a draft: nothing changes on the page until "Show N titles" applies it to the URL.
 * Esc and the scrim discard the draft. N comes from `GET /api/browse?…&limit=1` (`total`), fetched in
 * On Surflix only: the API gives no total for Not on Surflix yet / Everything, which read "Show titles".
 *
 * Menus use the menu-button pattern of SortMenu (aria-haspopup="menu", menuitemradio rows).
 * Year is a range (from–to, either end open; one year = from == to) with decade quick picks. It is not a
 * menu (it holds two selects), so >=768 it is a non-modal popover: aria-haspopup="dialog", Esc returns
 * focus to the button, a click outside or Tab out of it closes it. Each change applies at once there, like
 * the other dropdowns; in the phone sheet it edits the draft.
 * Styles: `.rq3-*` in app/(guest)/request.css; the sheet reuses the Account sheet frame
 * (`.sb3-scrim`, `.sb3-sheet`, components/site-bar.css).
 */
'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SlidersHorizontal, X, ChevronDown, Check } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { SortMenu, type SortOption } from '@/components/ui/sort-menu';
import { cn } from '@/lib/utils';
import '@/components/site-bar.css';

export type CatalogType = '' | 'movie' | 'tv';
export interface CatalogFilters {
  type: CatalogType;
  genre: string;
  /** 4-digit years or '' (open end); from <= to once applied */
  yearFrom: string;
  yearTo: string;
}

const TYPES: CatalogType[] = ['', 'movie', 'tv'];
const EMPTY: CatalogFilters = { type: '', genre: '', yearFrom: '', yearTo: '' };

/** Decade quick picks; `older` = everything up to 1979. */
const DECADES: { key: string; from: string; to: string }[] = [
  { key: '2020', from: '2020', to: '2029' },
  { key: '2010', from: '2010', to: '2019' },
  { key: '2000', from: '2000', to: '2009' },
  { key: '1990', from: '1990', to: '1999' },
  { key: '1980', from: '1980', to: '1989' },
  { key: 'older', from: '', to: '1979' },
];

/** Put a range the right way round (the API does the same). */
export function orderedYears(from: string, to: string): { yearFrom: string; yearTo: string } {
  return from && to && Number(from) > Number(to) ? { yearFrom: to, yearTo: from } : { yearFrom: from, yearTo: to };
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Chip / button text for a range: "2001", "1995–1999", "1990s", "Before 1980", "2015 and later". */
export function yearLabel(t: T, from: string, to: string): string {
  if (!from && !to) return '';
  const dec = DECADES.find((d) => d.from === from && d.to === to);
  if (dec) return dec.key === 'older' ? t('hub.browse3.year.olderChip') : t('hub.browse3.year.decade', { d: dec.key });
  if (from && to) return from === to ? from : t('hub.browse3.year.range', { from, to });
  return from ? t('hub.browse3.year.since', { y: from }) : t('hub.browse3.year.until', { y: to });
}

/** Decade picks + From / To selects. Shared by the >=768 popover and the phone sheet. */
function YearFields({
  from,
  to,
  years,
  onChange,
  idBase,
}: {
  from: string;
  to: string;
  years: string[];
  onChange: (r: { yearFrom: string; yearTo: string }) => void;
  idBase: string;
}) {
  const { t } = useLang();
  const pick = (f: string, tt: string) => onChange(orderedYears(f, tt));
  const sel = (key: 'from' | 'to', value: string) => (
    <div className="rq3-field rq3-yr-end">
      <label htmlFor={`${idBase}-${key}`} className="rq3-field-label">{t(`hub.browse3.year.${key}`)}</label>
      <div className="rq3-select">
        <select
          id={`${idBase}-${key}`}
          value={value}
          data-set={value ? '' : undefined}
          onChange={(e) => (key === 'from' ? pick(e.target.value, to) : pick(from, e.target.value))}
        >
          <option value="">{t('hub.browse3.year.any')}</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </div>
    </div>
  );
  return (
    <>
      <div className="rq3-field">
        <span id={`${idBase}-dec`} className="rq3-field-label rq3-yr-dec-label">{t('hub.browse3.year.decades')}</span>
        <div className="rq3-yr-decs" role="group" aria-labelledby={`${idBase}-dec`}>
          {DECADES.map((d) => {
            const on = d.from === from && d.to === to;
            return (
              <button
                key={d.key}
                type="button"
                aria-pressed={on}
                className={cn('rq3-yr-dec', on && 'rq3-yr-dec--on')}
                // pressing the chosen decade again clears it
                onClick={() => (on ? pick('', '') : pick(d.from, d.to))}
              >
                {d.key === 'older' ? t('hub.browse3.year.older') : t('hub.browse3.year.decade', { d: d.key })}
              </button>
            );
          })}
        </div>
      </div>
      <div className="rq3-yr-ends">
        {sel('from', from)}
        {sel('to', to)}
      </div>
    </>
  );
}

/** >=768: the Year dropdown button (`.rq3-dd` look) with a non-modal popover holding YearFields. */
function YearMenu({
  from,
  to,
  years,
  onChange,
}: {
  from: string;
  to: string;
  years: string[];
  onChange: (r: { yearFrom: string; yearTo: string }) => void;
}) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const label = yearLabel(t, from, to);
  const set = !!(from || to);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = 320; // matches .rq3-yr-pop width
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  }, [open]);

  // focus the chosen decade (or the first one) once placed
  const placed = open && !!pos;
  useEffect(() => {
    if (!placed) return;
    const el = pop.current;
    (el?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el?.querySelector<HTMLElement>('button, select'))?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as Node;
      if (!pop.current?.contains(tgt) && !btn.current?.contains(tgt)) close(false);
    };
    const onMove = (e: Event) => {
      if (e.type === 'scroll' && e.target instanceof Node && pop.current?.contains(e.target)) return;
      close(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${t('hub.browse2.filter.year')}: ${label || t('hub.browse2.filter.anyYear')}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn('rq3-dd', set && 'rq3-dd--set', open && 'rq2-sort--open')}
      >
        <span>{label || t('hub.browse2.filter.year')}</span>
        <ChevronDown className="rq2-sort-chev" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={pop}
          id={id}
          role="dialog"
          aria-label={t('hub.browse2.filter.year')}
          className="rq2-sort-pop rq3-yr-pop"
          style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              close(true);
            }
          }}
          onBlur={(e) => {
            // Tab (or Shift+Tab) out of the popover closes it; focus moving inside does not
            const next = e.relatedTarget as Node | null;
            if (next && !pop.current?.contains(next) && next !== btn.current) close(false);
          }}
        >
          <YearFields idBase={id} from={from} to={to} years={years} onChange={onChange} />
          <button
            type="button"
            className="rq2-sort-item rq3-yr-any"
            onClick={() => {
              onChange({ yearFrom: '', yearTo: '' });
              close(true);
            }}
          >
            <span>{t('hub.browse2.filter.anyYear')}</span>
            {!set && <Check className="rq2-sort-check" aria-hidden="true" />}
          </button>
        </div>
      )}
    </>
  );
}

/** All / Films / Series as a radio group with a roving tabindex (same keys as the scope switch). */
function TypeSegmented({
  value,
  onChange,
  size,
  labelledBy,
}: {
  value: CatalogType;
  onChange: (v: CatalogType) => void;
  size: 'toolbar' | 'sheet';
  labelledBy?: string;
}) {
  const { t } = useLang();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const label = (v: CatalogType) =>
    v === '' ? t('hub.browse3.type.all') : t(v === 'movie' ? 'hub.browse2.filter.movie' : 'hub.browse2.filter.tv');
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % TYPES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + TYPES.length) % TYPES.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TYPES.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(TYPES[next]);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : t('hub.browse3.type')}
      aria-labelledby={labelledBy}
      className={cn('rq3-seg', size === 'sheet' && 'rq3-seg--sheet')}
    >
      {TYPES.map((v, i) => {
        const on = v === value;
        return (
          <button
            key={v || 'all'}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(v)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn('rq3-seg-btn', on && 'rq3-seg-btn--on')}
          >
            {label(v)}
          </button>
        );
      })}
    </div>
  );
}

interface ToolbarProps<S extends string> {
  filters: CatalogFilters;
  onFilters: (patch: Partial<CatalogFilters>) => void;
  genreOptions: SortOption<string>[];
  /** the years the From / To selects offer, newest first */
  years: string[];
  genreName: (id: string) => string;
  sort: S;
  sortOptions: SortOption<S>[];
  onSort: (s: S) => void;
  /** URL for `GET /api/browse` with a draft's filters and limit=1, for the sheet's count; null = no count here */
  countUrl: (f: CatalogFilters) => string | null;
}

export function CatalogToolbar<S extends string>({
  filters,
  onFilters,
  genreOptions,
  years,
  genreName,
  sort,
  sortOptions,
  onSort,
  countUrl,
}: ToolbarProps<S>) {
  const { t } = useLang();
  const [sheet, setSheet] = useState(false);
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const hasYear = !!(filters.yearFrom || filters.yearTo);
  const n = (filters.type ? 1 : 0) + (filters.genre ? 1 : 0) + (hasYear ? 1 : 0);
  const typeName = filters.type === 'movie' ? t('hub.browse2.filter.movie') : filters.type === 'tv' ? t('hub.browse2.filter.tv') : '';

  const sortMenu = (
    <SortMenu variant="sort" align="end" label={t('hub.browse2.sort.label')} value={sort} options={sortOptions} onChange={onSort} className="rq3-sort-slot" />
  );

  const chip = (label: string, clear: () => void, phoneOnly?: boolean) => (
    <button
      type="button"
      className={cn('rq3-chip', phoneOnly && 'rq3-chip--phone')}
      aria-label={t('hub.browse3.chip.remove', { label })}
      onClick={clear}
    >
      <span>{label}</span>
      <span className="rq3-chip-x" aria-hidden="true">
        <X />
      </span>
    </button>
  );

  const closeSheet = useCallback((refocus: boolean) => {
    setSheet(false);
    if (refocus) requestAnimationFrame(() => filtersBtn.current?.focus());
  }, []);

  return (
    <>
      <div className="rq3-toolbar" role="group" aria-label={t('hub.browse2.filter.label')}>
        {/* >=768 */}
        <div className="rq3-wide">
          <TypeSegmented size="toolbar" value={filters.type} onChange={(type) => onFilters({ type })} />
          <SortMenu
            variant="dropdown"
            set={!!filters.genre}
            label={t('hub.browse2.filter.genre')}
            chipLabel={filters.genre ? genreName(filters.genre) : t('hub.browse2.filter.genre')}
            value={filters.genre}
            options={genreOptions}
            onChange={(genre) => onFilters({ genre })}
          />
          <YearMenu from={filters.yearFrom} to={filters.yearTo} years={years} onChange={(r) => onFilters(r)} />
        </div>
        {/* <768 */}
        <button
          ref={filtersBtn}
          type="button"
          className={cn('rq3-filters', n > 0 && 'rq3-filters--set')}
          aria-haspopup="dialog"
          aria-expanded={sheet}
          onClick={() => (sheet ? closeSheet(false) : setSheet(true))}
        >
          <SlidersHorizontal aria-hidden="true" />
          <span>{n > 0 ? t('hub.browse3.filtersN', { n }) : t('hub.browse3.filters')}</span>
        </button>
        {sortMenu}
      </div>

      {n > 0 && (
        // only Type set: nothing to show here at >=768 (the segmented shows it), so the row hides there
        <div className={cn('rq3-chips', !filters.genre && !hasYear && 'rq3-chips--phone')}>
          {filters.type && chip(typeName, () => onFilters({ type: '' }), true)}
          {filters.genre && chip(genreName(filters.genre), () => onFilters({ genre: '' }))}
          {hasYear && chip(yearLabel(t, filters.yearFrom, filters.yearTo), () => onFilters({ yearFrom: '', yearTo: '' }))}
          <button type="button" className="rq2-textbtn" onClick={() => onFilters(EMPTY)}>
            {t('hub.browse2.filter.clear')}
          </button>
        </div>
      )}

      {sheet && (
        <FiltersSheet
          initial={filters}
          genreOptions={genreOptions}
          years={years}
          countUrl={countUrl}
          onApply={(f) => {
            onFilters(f);
            closeSheet(true);
          }}
          onClose={closeSheet}
        />
      )}
    </>
  );
}

/** Filters bottom sheet (145:4822). Behaves like the Account sheet: scrim, Esc, focus kept inside, focus returns. */
function FiltersSheet({
  initial,
  genreOptions,
  years,
  countUrl,
  onApply,
  onClose,
}: {
  initial: CatalogFilters;
  genreOptions: SortOption<string>[];
  years: string[];
  countUrl: (f: CatalogFilters) => string | null;
  onApply: (f: CatalogFilters) => void;
  onClose: (refocus: boolean) => void;
}) {
  const { t, lang } = useLang();
  const [draft, setDraft] = useState<CatalogFilters>(initial);
  const [count, setCount] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const fmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US');

  // the result count for the draft (the API gives `total` in On Surflix only)
  const url = countUrl(draft);
  useEffect(() => {
    if (!url) return setCount(null);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(url, { cache: 'no-store', signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { total: number | null } | null) => setCount(d?.total ?? null))
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') setCount(null);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [url]);

  useEffect(() => {
    const el = ref.current;
    el?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(true);
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const nodes = Array.from(
        el.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), select')
      );
      if (!nodes.length) return;
      const i = nodes.indexOf(document.activeElement as HTMLElement);
      const next = i === -1 ? 0 : e.shiftKey ? (i - 1 + nodes.length) % nodes.length : (i + 1) % nodes.length;
      e.preventDefault();
      nodes[next]?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const showLabel =
    count == null ? t('hub.browse3.show.any') : count === 1 ? t('hub.browse3.show.one') : t('hub.browse3.show', { n: fmt.format(count) });

  const select = (key: 'genre', label: string, options: SortOption<string>[]) => (
    <div className="rq3-field">
      <label htmlFor={`${id}-${key}`} className="rq3-field-label">{label}</label>
      <div className="rq3-select">
        <select
          id={`${id}-${key}`}
          value={draft[key]}
          data-set={draft[key] ? '' : undefined}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </div>
    </div>
  );

  return (
    <>
      <div className="sb3-scrim" aria-hidden="true" onClick={() => onClose(false)} />
      <div ref={ref} className="sb3-sheet rq3-fsheet" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <span className="sb3-handle" aria-hidden="true" />
        <div className="rq3-fsheet-head">
          <h2 id={`${id}-title`} className="rq3-fsheet-title">{t('hub.browse3.filters')}</h2>
          <button type="button" className="rq2-textbtn rq2-textbtn--edge-r" onClick={() => setDraft(EMPTY)}>
            {t('hub.browse3.reset')}
          </button>
        </div>
        <div className="rq3-field">
          <span id={`${id}-type`} className="rq3-field-label">{t('hub.browse3.type')}</span>
          <TypeSegmented size="sheet" labelledBy={`${id}-type`} value={draft.type} onChange={(type) => setDraft((d) => ({ ...d, type }))} />
        </div>
        {select('genre', t('hub.browse2.filter.genre'), genreOptions)}
        <fieldset className="rq3-yr-set">
          <legend className="rq3-field-label">{t('hub.browse2.filter.year')}</legend>
          <YearFields idBase={`${id}-yr`} from={draft.yearFrom} to={draft.yearTo} years={years} onChange={(r) => setDraft((d) => ({ ...d, ...r }))} />
        </fieldset>
        <button type="button" className="rq-btn rq-btn-primary rq3-fsheet-show" onClick={() => onApply(draft)}>
          {showLabel}
        </button>
      </div>
    </>
  );
}
