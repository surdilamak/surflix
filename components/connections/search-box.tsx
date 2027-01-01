/**
 * SearchBox — search films/series in the Surflix library (title, original title, director).
 * Results carry the connection count; a title without a map can still be opened (the "no map yet" page).
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl } from '@/lib/jellyfin';
import { useLang } from './lang-provider';
import { usePageAccent } from './v2/accent';
import { useOneDomain } from '@/components/one-domain-context';
import { Search, X } from 'lucide-react';

interface Result {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
  jellyfinId: string | null;
  directors: string | null;
  refCount: number;
}

export interface SearchPick {
  tmdbId: number;
  mediaType: string;
  title: string;
}

export function SearchBox({
  variant = 'hero',
  onPick,
  placeholder,
}: {
  /** v2 = IA stage 2 dark field + Find a title (ref-v2.css) */
  variant?: 'hero' | 'compact' | 'v2';
  /** If provided and it returns true, the selection is considered handled (no page navigation). */
  onPick?: (r: SearchPick) => boolean | void;
  placeholder?: string;
}) {
  const { t } = useLang();
  const accent = usePageAccent();
  const one = useOneDomain() && variant === 'v2';
  const inputRef = useRef<HTMLInputElement>(null);
  const config = useAppConfig();
  const { portalPath, hubHref } = usePortal();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/library/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((d) => {
          setResults(d.results ?? []);
          setActive(-1);
          setLoading(false);
        })
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q]);

  // close on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const go = (r: Result) => {
    if (onPick && onPick(r)) {
      setOpen(false);
      return;
    }
    window.location.href = portalPath(`/${r.mediaType}/${r.tmdbId}`) || '/';
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'Enter') {
      const pick = results[active] ?? results[0];
      if (pick) {
        e.preventDefault();
        go(pick);
      }
    }
  };

  const showPanel = open && q.trim().length >= 2;

  return (
    <div ref={boxRef} className={`ref-search ref-search--${variant}${one ? ' ref-search--one' : ''}`} data-quiet={variant === 'v2' && !accent ? '' : undefined}>
      {/* ONE_DOMAIN (round 2, C2.6): the pill field alone; Enter opens the first result, so no Find a title button */}
      <div className={one ? 'field-search' : 'ref-search-row'}>
        {/* a real (visually hidden) label: the placeholder is only an example and disappears on typing */}
        <label htmlFor={inputId} className="ref-sr">
          {t('search.label')}
        </label>
        {one && <Search aria-hidden="true" />}
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          // the compact box is narrow on phones (film page): a short example that is never cut off
          placeholder={placeholder ?? t(variant === 'compact' ? 'search.placeholderShort' : 'hero.placeholder')}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="ref-search-list"
          autoComplete="off"
          spellCheck={false}
        />
        {one ? (
          q && (
            <button
              type="button"
              className="field-search-clear"
              aria-label={t('hub.search.clear')}
              onClick={() => {
                setQ('');
                inputRef.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </button>
          )
        ) : (
        <button type="button" className="ref-btn" onClick={() => (results[0] ? go(results[active] ?? results[0]) : setOpen(true))}>
          {t('hero.cta')}
        </button>
        )}
      </div>

      {/* No match in the library: not a dead end. Offer the Request Hub search with the same words. */}
      {showPanel && results.length === 0 && !loading && (
        <div id="ref-search-list" className="ref-search-panel ref-search-empty" role="status">
          <p>{t('search.none', { q: q.trim() })}</p>
          <a className={one ? 'btn btn--secondary' : 'ref-btn'} href={hubHref(`/browse?q=${encodeURIComponent(q.trim())}`)}>
            {t('search.noneAction')}
          </a>
          <small>{t('search.noneHint')}</small>
        </div>
      )}

      {showPanel && results.length > 0 && (
        <ul id="ref-search-list" role="listbox" className="ref-search-panel">
          {results.map((r, i) => (
            <li key={`${r.mediaType}-${r.tmdbId}`} role="option" aria-selected={i === active}>
              <a
                href={portalPath(`/${r.mediaType}/${r.tmdbId}`) || '/'}
                data-active={i === active ? '' : undefined}
                onMouseEnter={() => setActive(i)}
                onClick={(e) => {
                  if (onPick && onPick(r)) {
                    e.preventDefault();
                    setOpen(false);
                  }
                }}
              >
                <span className="ref-search-thumb">
                  {r.jellyfinId && config?.jellyfinUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={posterUrl(r.jellyfinId, config.jellyfinUrl, 120)} alt="" loading="lazy" />
                  )}
                </span>
                <span className="ref-search-text">
                  <b>{r.title}</b>
                  <small>
                    {[r.year, r.mediaType === 'tv' ? 'Series' : 'Film', r.directors?.split(', ')[0]].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="ref-search-meta" data-none={r.refCount === 0 ? '' : undefined}>
                  {r.refCount === 0 ? t('search.unmapped') : r.refCount === 1 ? t('search.connection') : t('search.connections', { n: r.refCount })}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
