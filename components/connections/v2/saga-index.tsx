/**
 * Watch in order — index v2 (IA stage 2 round 2, Figma 106:3796 at 1440 / 106:3975 at 390).
 *
 * Header (title, tagline, lens switch) · "{n} sagas" + how sagas are built · one card per saga
 * (the title link is stretched over the card; on touch the lane scrolls above it): name, title count, the first posters in story order and "+N" ·
 * the lines of two titles as a compact list · "Not every title has one" with Browse connections.
 * Server data (listSagas) passed in by the page, so the list is in the first HTML.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl } from '@/lib/jellyfin';
import type { SagaCard } from '@/lib/connections';
import { useLang } from '../lang-provider';
import { ExploreLens } from './explore-lens';
import { PageHeader } from '@/components/guest/page-header';
import { useOneDomain } from '@/components/one-domain-context';
import { SagaTrack } from '@/components/guest/saga-track';

const DESK = 4; // posters on a card from 768px (frame 106:3796)
const PHONE = 3; // posters on a phone card (frame 106:3975)
const LANE = 12; // ONE_DOMAIN lane: more than a 1728 card can show, so the fade always has something to cut

/** lower case, accents dropped: "pokemon" finds Pokémon */
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface LibHit {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
}

/**
 * ONE_DOMAIN (Uli M6): a filter with no saga is not a dead end. Titles in the library that match are listed (they
 * exist, they just have no order), then the rule in one line, then the Catalog search and a way back to every saga.
 */
function NoOrder({ q, onClear }: { q: string; onClear: () => void }) {
  const { t } = useLang();
  const [hits, setHits] = useState<LibHit[] | null>(null);
  useEffect(() => {
    const term = q.trim();
    setHits(null);
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/library/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((d: { results?: LibHit[] }) => setHits((d.results ?? []).slice(0, 5)))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q]);
  return (
    <div className="rx-tile rx-nofilter" aria-labelledby="rx-nofilter-h">
      <h3 id="rx-nofilter-h" className="t-heading">{t('hub.order.empty.h', { q: q.trim() })}</h3>
      <p className="rx-nofilter-rule">{t('hub.order.empty.rule')}</p>
      {/* its own line (copy review): the rule is 4 lines at 390 as one paragraph, the hand-curation note reads as an aside */}
      <p className="rx-nofilter-hand">{t('hub.order.empty.hand')}</p>
      {hits && hits.length > 0 && (
        <>
          <p className="rx-nofilter-sub">{t('hub.order.empty.titles')}</p>
          <ul className="rx-nofilter-list">
            {hits.map((h) => (
              <li key={`${h.mediaType}:${h.tmdbId}`}>
                <a href={`/title/${h.mediaType}/${h.tmdbId}`}>
                  {h.title}
                  {h.year ? <small>{h.year}</small> : null}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="rx-nofilter-actions">
        <a className="btn btn--secondary" href={`/catalog?q=${encodeURIComponent(q.trim())}`}>{t('hub.order.empty.catalog')}</a>
        <button type="button" className="btn btn--quiet" onClick={onClear}>{t('hub.order.empty.clear')}</button>
      </div>
    </div>
  );
}

export function SagaIndexV2({ sagas, jellyfinUrl, members }: { sagas: SagaCard[]; jellyfinUrl: string; members?: Record<string, string[]> }) {
  const { t, lang } = useLang();
  const one = useOneDomain();
  const filterOn = one && !!members;
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // ?q= is read after mount (the list is server-rendered in full first), and kept in the URL so it can be shared
  useEffect(() => {
    if (!filterOn) return;
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) setQ(v.slice(0, 80));
  }, [filterOn]);
  useEffect(() => {
    if (!filterOn) return;
    const url = new URL(window.location.href);
    if (q.trim()) url.searchParams.set('q', q.trim());
    else url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', url.toString());
  }, [q, filterOn]);
  const term = norm(q.trim());
  /** null = the saga does not match; '' = its name matches; a title = it matches through that member */
  const hit = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const s of sagas) {
      if (!term || norm(s.name).includes(term)) m.set(s.id, '');
      else m.set(s.id, members?.[s.id]?.find((x) => norm(x).includes(term)) ?? null);
    }
    return m;
  }, [sagas, members, term]);
  const shownOf = (list: SagaCard[]) => (filterOn && term ? list.filter((s) => hit.get(s.id) !== null) : list);
  const { portalPath } = usePortal();
  const fmt = (n: number) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
  const sagaHref = (id: string) => portalPath(`/timeline/${id}`) || `/timeline/${id}`;

  const titles = sagas.reduce((n, s) => n + s.total, 0);
  const runs = shownOf(sagas.filter((s) => s.total > 2));
  const pairs = shownOf(sagas.filter((s) => s.total === 2));
  const matches = runs.length + pairs.length;

  return (
    <div className={one ? 'rx-page rx-page--one' : 'rx-page'}>
      {/* ONE_DOMAIN: the shared page head (SITEWIDE-DIRECTION §6.4), lens switch in the aside; flag off as before */}
      {one ? (
        <PageHeader title={t('hub.explore.order.name')} lead={t('hub.explore.order.desc3')} aside={<ExploreLens current="order" />} lens />
      ) : (
      <header className="rx-head">
        <div className="rx-head-copy">
          <h1 className="rx-title">{t('hub.explore.order.name')}</h1>
          <p className="rx-sub">{t('hub.explore.order.desc')}</p>
        </div>
        <ExploreLens current="order" />
      </header>
      )}

      <section className="rx-sagas" aria-labelledby="rx-sagas-h">
        {filterOn && (
          // ONE_DOMAIN (Uli M5): filter in place, saga names and the titles inside them
          <div className="rx-sfilter" role="search">
            <div className="field-search">
              <label htmlFor="rx-sfilter-q" className="rx-sr">{t('hub.order.filter.label')}</label>
              <Search aria-hidden="true" />
              <input
                ref={inputRef}
                id="rx-sfilter-q"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value.slice(0, 80))}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && q) {
                    e.preventDefault();
                    setQ('');
                  }
                }}
                placeholder={t('hub.order.filter.placeholder')}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="rx-sfilter-n"
                enterKeyHint="search"
              />
              {q && (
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
              )}
            </div>
            <p id="rx-sfilter-n" className="rx-sfilter-n" aria-live="polite">
              {term ? (matches === 1 ? t('hub.order.filter.count1') : t('hub.order.filter.count', { n: fmt(matches) })) : ''}
            </p>
          </div>
        )}
        {/* while filtering, the live count above already says how many match; the total heading stays for screen readers */}
        <h2 id="rx-sagas-h" className={filterOn && term ? 'sr-only' : 'rx-h2'}>{t('tl.index.heading', { n: fmt(sagas.length) })}</h2>
        {/* while filtering, the results sit right under the heading (the caption comes back on clear) */}
        {!(filterOn && term) && <p className="rx-sagas-cap">{t('tl.index.caption', { n: fmt(titles) })}</p>}


        {sagas.length === 0 ? (
          <p className="rx-state" style={{ marginTop: 24 }}>{t('rx.error')}</p>
        ) : filterOn && term && matches === 0 ? (
          <NoOrder q={q} onClear={() => { setQ(''); inputRef.current?.focus(); }} />
        ) : filterOn && runs.length === 0 ? null : (
          <ul className="rx-saga-grid">
            {runs.map((s) => {
              const shown = s.entries.slice(0, DESK);
              return (
                <li key={s.id} className="rx-tile rx-saga-card">
                  <h3 className="rx-saga-name">
                    <a className="rx-stretch" href={sagaHref(s.id)}>{s.name}</a>
                  </h3>
                  <p className="rx-saga-count">
                    {t('tl.index.titles', { n: fmt(s.total) })}
                    {filterOn && term && hit.get(s.id) ? <span className="rx-saga-via"> · {t('hub.order.filter.via', { title: hit.get(s.id)! })}</span> : null}
                  </p>
                  {one ? (
                    // ONE_DOMAIN (SITEWIDE-DIRECTION §6.4, round 2): the card fills with the saga's titles as a
                    // numbered track in story order, fading where it is cut and ending in "+N more"
                    // Touch (pending-1 #2): the lane scrolls sideways with snap instead of stopping at ~3 posters. It
                    // sits above the stretched title link (CSS, any-pointer: coarse), so the card is never one link
                    // wrapped around a scroller: the title stays the link, a swipe scrolls the lane, a tap on the
                    // lane opens the saga (the browser sends no click after a pan). Keyboard and screen readers use
                    // the title link; the lane stays aria-hidden and out of the tab order.
                    <div className="rx-saga-lane" onClick={() => window.location.assign(sagaHref(s.id))}>
                    <SagaTrack
                      className="rx-saga-track"
                      hidden
                      scroll
                      total={s.total}
                      items={s.entries.slice(0, LANE).map((e) => ({
                        key: e.key,
                        title: e.title,
                        src: e.jellyfinId && jellyfinUrl ? posterUrl(e.jellyfinId, jellyfinUrl, 160) : null,
                        missing: t('tl.missing'),
                      }))}
                    />
                    </div>
                  ) : (
                  <div className="rx-saga-shelf" aria-hidden="true">
                    {shown.map((e, i) => (
                      <span key={e.key} className="rx-saga-poster" data-desk-only={i >= PHONE ? '' : undefined}>
                        {e.jellyfinId && jellyfinUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={posterUrl(e.jellyfinId, jellyfinUrl, 160)} alt="" width={64} height={96} loading="lazy" decoding="async" />
                        ) : (
                          <span className="rx-saga-ghost">{t('tl.missing')}</span>
                        )}
                      </span>
                    ))}
                    {s.total > PHONE && (
                      <span className="rx-saga-rest">
                        <span className="rx-phone-only">+{s.total - Math.min(PHONE, shown.length)}</span>
                        <span className="rx-desk-only">+{s.total - shown.length}</span>
                      </span>
                    )}
                  </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {pairs.length > 0 && (
          <div className="rx-pairs">
            <h3 className="rx-pairs-h">{t('tl.index.pairs', { n: fmt(pairs.length) })}</h3>
            <ul>
              {pairs.map((s) => (
                <li key={s.id}>
                  <a href={sagaHref(s.id)}>
                    {s.name}
                    {filterOn && term && hit.get(s.id) ? <small>{t('hub.order.filter.via', { title: hit.get(s.id)! })}</small> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rx-tile rx-none" aria-labelledby="rx-none-h">
        <div>
          <h2 id="rx-none-h" className="rx-h2">{t('tl.index.noneHeading')}</h2>
          <p className="rx-none-text">{t('tl.index.noneBody')}</p>
        </div>
        <a className={one ? 'btn btn--secondary' : 'rx-btn'} href={portalPath('') || '/'}>{t('rx.tl.browse')}</a>
      </section>
    </div>
  );
}
