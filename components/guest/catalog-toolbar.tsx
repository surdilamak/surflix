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
 * Styles: `.rq3-*` in app/(guest)/request.css; the sheet reuses the Account sheet frame
 * (`.sb3-scrim`, `.sb3-sheet`, components/site-bar.css).
 */
'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { SlidersHorizontal, X, ChevronDown } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { SortMenu, type SortOption } from '@/components/ui/sort-menu';
import { cn } from '@/lib/utils';
import '@/components/site-bar.css';

export type CatalogType = '' | 'movie' | 'tv';
export interface CatalogFilters {
  type: CatalogType;
  genre: string;
  year: string;
}

const TYPES: CatalogType[] = ['', 'movie', 'tv'];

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
  yearOptions: SortOption<string>[];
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
  yearOptions,
  genreName,
  sort,
  sortOptions,
  onSort,
  countUrl,
}: ToolbarProps<S>) {
  const { t } = useLang();
  const [sheet, setSheet] = useState(false);
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const n = (filters.type ? 1 : 0) + (filters.genre ? 1 : 0) + (filters.year ? 1 : 0);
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
          <SortMenu
            variant="dropdown"
            set={!!filters.year}
            label={t('hub.browse2.filter.year')}
            chipLabel={filters.year || t('hub.browse2.filter.year')}
            value={filters.year}
            options={yearOptions}
            onChange={(year) => onFilters({ year })}
          />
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
        <div className={cn('rq3-chips', !filters.genre && !filters.year && 'rq3-chips--phone')}>
          {filters.type && chip(typeName, () => onFilters({ type: '' }), true)}
          {filters.genre && chip(genreName(filters.genre), () => onFilters({ genre: '' }))}
          {filters.year && chip(filters.year, () => onFilters({ year: '' }))}
          <button type="button" className="rq2-textbtn" onClick={() => onFilters({ type: '', genre: '', year: '' })}>
            {t('hub.browse2.filter.clear')}
          </button>
        </div>
      )}

      {sheet && (
        <FiltersSheet
          initial={filters}
          genreOptions={genreOptions}
          yearOptions={yearOptions}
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
  yearOptions,
  countUrl,
  onApply,
  onClose,
}: {
  initial: CatalogFilters;
  genreOptions: SortOption<string>[];
  yearOptions: SortOption<string>[];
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

  const select = (key: 'genre' | 'year', label: string, options: SortOption<string>[]) => (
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
          <button type="button" className="rq2-textbtn rq2-textbtn--edge-r" onClick={() => setDraft({ type: '', genre: '', year: '' })}>
            {t('hub.browse3.reset')}
          </button>
        </div>
        <div className="rq3-field">
          <span id={`${id}-type`} className="rq3-field-label">{t('hub.browse3.type')}</span>
          <TypeSegmented size="sheet" labelledBy={`${id}-type`} value={draft.type} onChange={(type) => setDraft((d) => ({ ...d, type }))} />
        </div>
        {select('genre', t('hub.browse2.filter.genre'), genreOptions)}
        {select('year', t('hub.browse2.filter.year'), yearOptions)}
        <button type="button" className="rq-btn rq-btn-primary rq3-fsheet-show" onClick={() => onApply(draft)}>
          {showLabel}
        </button>
      </div>
    </>
  );
}
