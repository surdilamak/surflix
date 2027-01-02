/**
 * SiteSearch (IA stage 2, T16): the bar's search field and its results panel, on every host.
 *
 *  - The field: an input from 1280px; below that a search icon that opens a full-width field over the
 *    bar (site-bar.css, sb-search*).
 *  - Results: from 2 characters, 300ms after the last keystroke, GET /api/browse?scope=all&q=…&limit=6
 *    (a stale request is aborted). Each row says whether the title is On Surflix or not yet.
 *    A level-1 popover under the field from 768px; a full-screen sheet under the bar on phones.
 *  - A row opens that title's page `/title/{type}/{id}` (D3).
 *    Enter, or "See all results", goes to Browse › Everything with the query.
 *  - Loading: skeleton rows after 300ms. Error (429, 502, network): one line + "Search everything",
 *    which is the same Browse link. Nothing found: the Browse wording for an empty search.
 *  - Keyboard: a combobox. ↓/↑ move through the rows (and "See all results"), Enter opens the active
 *    row. Escape on the small-screen field closes the panel and the field at once and returns focus to
 *    the search icon (QA m2); on the 1280px field it closes the panel. Leaving the small-screen field
 *    while it is empty collapses it too, so it never sits over Sign in / Get access.
 *
 * API: GET /api/browse (.planning/api/API-CONTRACT.md, IA stage 2).
 */
'use client';

import { hubPublicPath } from '@/lib/portal-urls';
import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Search, X } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl } from '@/lib/jellyfin';
import { tmdbImage } from '@/lib/utils';
import { rankSuggestions } from '@/lib/search-rank';
import type { SiteHost } from '@/components/site-links';

interface Hit {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  posterPath: string | null;
  jellyfinId: string | null;
  onSurflix: boolean;
}

type Results =
  | { status: 'idle' }
  | { status: 'loading'; q: string }
  | { status: 'ready'; q: string; items: Hit[] }
  | { status: 'error'; q: string };

const MIN = 2;
const DEBOUNCE = 300;

export function SiteSearch({ host }: { host: SiteHost }) {
  const { t } = useLang();
  const { hubHref } = usePortal();
  const router = useRouter();
  const config = useAppConfig();
  const [open, setOpen] = useState(false); // the small-screen field (below 1280)
  const [panel, setPanel] = useState(false);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Results>({ status: 'idle' });
  const [late, setLate] = useState(false);
  const [active, setActive] = useState(-1);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const listId = useId();
  const base = config?.jellyfinUrl ?? '';
  const query = q.trim();

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // fetch 300ms after the last keystroke; abort the one before
  useEffect(() => {
    if (query.length < MIN) {
      setRes({ status: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      setRes({ status: 'loading', q: query });
      // 12 in, 6 out: the client re-rank (M6) can lift an exact match that upstream placed 7th-12th
      fetch(`/api/browse?scope=all&limit=12&q=${encodeURIComponent(query)}`, { cache: 'no-store', signal: ctrl.signal })
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status));
          const d: { items?: Hit[] } = await r.json();
          setRes({ status: 'ready', q: query, items: rankSuggestions(d.items ?? [], query).slice(0, 6) });
        })
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') setRes({ status: 'error', q: query });
        });
    }, DEBOUNCE);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query]);

  // skeleton rows only when a search takes longer than 300ms
  useEffect(() => {
    if (res.status !== 'loading') return setLate(false);
    const id = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(id);
  }, [res.status]);

  useEffect(() => setActive(-1), [res]);

  // a press outside the field and panel closes the panel
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (formRef.current && !formRef.current.contains(e.target as Node)) setPanel(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [panel]);

  const items = res.status === 'ready' ? res.items : [];
  const showPanel = panel && query.length >= MIN && res.status !== 'idle';
  // the options the arrow keys walk: each row, then "See all results" when there are rows
  const optionCount = items.length ? items.length + 1 : 0;

  function go(path: string) {
    setPanel(false);
    setOpen(false);
    router.push(hubPublicPath(path));
  }
  const browsePath = (s: string) => (s ? `/browse?scope=all&q=${encodeURIComponent(s)}` : '/browse?scope=all');
  const openHit = (h: Hit) => go(`/title/${h.mediaType}/${h.tmdbId}`);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (active >= 0 && active < items.length) return openHit(items[active]);
    go(browsePath(query));
  }

  function closeField() {
    setPanel(false);
    setOpen(false);
    iconRef.current?.focus();
  }

  // the small-screen field: focus leaving the form with nothing typed collapses it (QA m2)
  function onBlur(e: React.FocusEvent<HTMLFormElement>) {
    if (!open || q.trim()) return;
    const next = e.relatedTarget as Node | null;
    if (next && formRef.current?.contains(next)) return;
    setPanel(false);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (open) closeField();
      else setPanel(false);
      return;
    }
    if (!optionCount || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    setPanel(true);
    setActive((a) => {
      if (e.key === 'ArrowDown') return a + 1 >= optionCount ? 0 : a + 1;
      return a <= 0 ? optionCount - 1 : a - 1;
    });
  }

  const optId = (i: number) => `${listId}-o${i}`;
  const fmtMeta = (h: Hit) => [h.year, h.mediaType === 'tv' ? t('hub.poster.series') : t('hub.poster.movie')].filter(Boolean).join(' · ');

  function thumb(h: Hit) {
    if (h.jellyfinId && base) {
      return <Image src={posterUrl(h.jellyfinId, base, 120)} alt="" fill sizes="40px" unoptimized className="sb-hit-img" />;
    }
    const src = tmdbImage(h.posterPath, 'w185');
    if (src) return <Image src={src} alt="" fill sizes="40px" className="sb-hit-img" />;
    return null;
  }

  return (
    <>
      <button
        ref={iconRef}
        type="button"
        className="sb-icon sb-search-icon"
        aria-label={t('pb.search.open')}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Search aria-hidden="true" />
      </button>
      <form ref={formRef} role="search" className="sb-search" data-open={open ? '' : undefined} onSubmit={submit} onBlur={onBlur}>
        <label htmlFor={inputId} className="sb-sr">{t('pb.search')}</label>
        <Search className="sb-search-glyph" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-activedescendant={showPanel && active >= 0 ? optId(active) : undefined}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={100}
          placeholder={t('pb.search.placeholder')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPanel(true);
          }}
          onFocus={() => setPanel(true)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="sb-icon sb-search-close" aria-label={t('pb.close')} onClick={closeField}>
          <X aria-hidden="true" />
        </button>

        <div className="sb-results" hidden={!showPanel}>
          {res.status === 'loading' && (
            late ? (
              <div className="sb-results-wait" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="sb-hit sb-hit--skel">
                    <span className="sb-hit-thumb" />
                    <span className="sb-hit-lines"><span /><span /></span>
                  </span>
                ))}
              </div>
            ) : null
          )}
          <p className="sb-sr" aria-live="polite">
            {res.status === 'loading' ? t('pb.search.loading') : res.status === 'ready' ? `${t('pb.search.results')}: ${res.items.length}` : ''}
          </p>

          {res.status === 'error' && (
            <div className="sb-results-note" role="alert">
              <p>{t('pb.search.error')}</p>
              <a className="sb-results-all" href={hubHref(browsePath(res.q))} onClick={(e) => { e.preventDefault(); go(browsePath(res.q)); }}>
                {t('hub.browse2.searchAll')}
                <ArrowRight aria-hidden="true" />
              </a>
            </div>
          )}

          {res.status === 'ready' && res.items.length === 0 && (
            <div className="sb-results-note">
              <p>{t('hub.browse.noneQuery', { q: res.q })}</p>
            </div>
          )}

          <ul id={listId} role="listbox" aria-label={t('pb.search.results')} className="sb-results-list" hidden={!items.length}>
            {items.map((h, i) => (
              <li
                key={`${h.mediaType}:${h.tmdbId}`}
                id={optId(i)}
                role="option"
                aria-selected={active === i}
                className="sb-hit"
                data-active={active === i ? '' : undefined}
                onMouseDown={(e) => e.preventDefault() /* keep focus in the field */}
                onClick={() => openHit(h)}
                onMouseEnter={() => setActive(i)}
              >
                {/* the box is reserved with the title's initial until the poster paints over it (M6) */}
                <span className="sb-hit-thumb">
                  <span className="sb-hit-initial" aria-hidden="true">{Array.from(h.title.trim())[0]?.toUpperCase() ?? ''}</span>
                  {thumb(h)}
                </span>
                <span className="sb-hit-lines">
                  <span className="sb-hit-title">{h.title}</span>
                  <span className="sb-hit-meta">{fmtMeta(h)}</span>
                </span>
                {h.onSurflix ? (
                  <span className="sb-hit-state sb-hit-state--on">
                    <Check aria-hidden="true" />
                    {t('pb.search.on')}
                  </span>
                ) : (
                  <span className="sb-hit-state">{t('pb.search.notOn')}</span>
                )}
              </li>
            ))}
            {items.length > 0 && (
              <li
                id={optId(items.length)}
                role="option"
                aria-selected={active === items.length}
                className="sb-results-all sb-results-all--row"
                data-active={active === items.length ? '' : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(browsePath(query))}
                onMouseEnter={() => setActive(items.length)}
              >
                {t('pb.search.all')}
                <ArrowRight aria-hidden="true" />
              </li>
            )}
          </ul>
        </div>
      </form>
    </>
  );
}
