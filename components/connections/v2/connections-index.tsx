/**
 * Connections index v2 (IA stage 2 round 2, Figma 105:3650 at 1440 / 105:3923 at 390).
 *
 * Header (title, tagline, lens switch) · search · "Titles with the most connections" (8 across, a
 * rail on phones) · "Seven ways titles connect" (4 + 3, the review note under the heading, S13) ·
 * "Every title in the library" with A–Z text buttons (S6) and one letter shown at a time.
 *
 * Data: /api/connections/films (approved connections per title) and /api/library/index (every
 * library title + its connection count). Counts per type are unique approved pairs, so the seven
 * numbers add up to the Explore index's connection total. Loading and error states for both.
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { usePortal } from '@/lib/hooks/use-portal';
import { REL_VAR, filmKey, posterOf, type IndexRow, type PortalFilm } from '@/lib/portal-data';
import { REL_ORDER } from '@/lib/i18n';
import { useLang } from '../lang-provider';
import { SearchBox } from '../search-box';
import { letterOf } from '../title-index';
import { ExploreLens } from './explore-lens';
import { PageHeader } from '@/components/guest/page-header';
import { useOneDomain } from '@/components/one-domain-context';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T };

function useJson<T>(url: string, pick: (d: unknown) => T) {
  const [v, setV] = useState<Load<T>>({ state: 'loading' });
  const run = useCallback(() => {
    setV({ state: 'loading' });
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setV({ state: 'ok', data: pick(d) }))
      .catch(() => setV({ state: 'error' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(run, [run]);
  return [v, run] as const;
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { t } = useLang();
  const one = useOneDomain();
  return (
    <div className="rx-state" role="alert">
      <p style={{ margin: 0 }}>{t('rx.error')}</p>
      <button type="button" className={one ? 'btn btn--secondary' : 'rx-btn'} style={{ marginTop: 12 }} onClick={onRetry}>
        {t('rx.retry')}
      </button>
    </div>
  );
}

export function ConnectionsIndexV2() {
  const { t, lang } = useLang();
  const one = useOneDomain();
  const config = useAppConfig();
  const { portalPath } = usePortal();
  const [films, retryFilms] = useJson<PortalFilm[]>('/api/connections/films', (d) => (d as { films: PortalFilm[] }).films);
  const [rows, retryRows] = useJson<IndexRow[]>('/api/library/index', (d) => (d as { titles: IndexRow[] }).titles);
  const [letter, setLetter] = useState<string | null>(null);
  const fmt = (n: number) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
  const countLabel = (n: number) => (n === 1 ? t('rx.count1') : t('rx.count', { n: fmt(n) }));

  const top = useMemo(
    () => (films.state === 'ok' ? [...films.data].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)).slice(0, 8) : []),
    [films]
  );

  // unique approved pairs per relationship type
  const perType = useMemo(() => {
    const m = new Map<string, Set<string>>();
    if (films.state !== 'ok') return m;
    for (const f of films.data) {
      const a = filmKey(f.mediaType, f.tmdbId);
      for (const r of f.refs) {
        const b = filmKey(r.mediaType, r.tmdbId);
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!m.has(r.relationship)) m.set(r.relationship, new Set());
        m.get(r.relationship)!.add(key);
      }
    }
    return m;
  }, [films]);

  const byLetter = useMemo(() => {
    const m = new Map<string, IndexRow[]>();
    if (rows.state !== 'ok') return m;
    for (const r of rows.data) {
      const l = letterOf(r[2]);
      if (!m.has(l)) m.set(l, []);
      m.get(l)!.push(r);
    }
    // sort the way the letters are picked: leading The / A / An ignored ("The Acolyte" sits under A)
    const key = (title: string) => title.replace(/^(the|a|an)\s+/i, '');
    for (const list of m.values()) list.sort((x, y) => key(x[2]).localeCompare(key(y[2]), undefined, { sensitivity: 'base' }));
    return m;
  }, [rows]);
  // "Q: 1 title" / "C: 84 titles" (copy review: the plural key alone read "1 titles")
  const letterCount = (l: string) => {
    const n = byLetter.get(l)?.length ?? 0;
    return n === 1 ? t('rx.az.letterCount1', { l }) : t('rx.az.letterCount', { l, n: fmt(n) });
  };
  const current = letter ?? LETTERS.find((l) => byLetter.has(l)) ?? 'A';
  const list = byLetter.get(current) ?? [];

  return (
    <div className={one ? 'rx-page rx-page--one' : 'rx-page'}>
      {/* ONE_DOMAIN: the shared page head (SITEWIDE-DIRECTION §6.4), lens switch in the aside; flag off as before */}
      {one ? (
        <PageHeader title={t('hub.explore.connections.name')} lead={t('hub.explore.connections.desc')} aside={<ExploreLens current="map" />} lens />
      ) : (
      <header className="rx-head">
        <div className="rx-head-copy">
          <h1 className="rx-title">{t('hub.explore.connections.name')}</h1>
          <p className="rx-sub">{t('hub.explore.connections.desc')}</p>
        </div>
        <ExploreLens current="map" />
      </header>
      )}

      <div className="rx-idx-search">
        <SearchBox variant="v2" />
      </div>

      {/* ── Titles with the most connections ── */}
      <section className="rx-section" aria-labelledby="rx-top-h" style={{ marginTop: 48 }}>
        <h2 id="rx-top-h" className="rx-h2">{t('rx.top.h')}</h2>
        <p className="rx-h2-sub">{t('rx.top.sub')}</p>
        {films.state === 'error' ? (
          <div style={{ marginTop: 16 }}><ErrorState onRetry={retryFilms} /></div>
        ) : (
          <ul className="rx-rail" aria-busy={films.state === 'loading' || undefined}>
            {films.state === 'loading'
              ? Array.from({ length: 8 }, (_, i) => (
                  <li key={i}>
                    <span className="rx-poster rx-skel" />
                    <span className="rx-cap">&nbsp;</span>
                    <span className="rx-cap-sub">&nbsp;</span>
                  </li>
                ))
              : top.map((f) => {
                  const src = posterOf(f, config?.jellyfinUrl, 342);
                  return (
                    <li key={filmKey(f.mediaType, f.tmdbId)}>
                      <a className="rx-poster-link" href={portalPath(`/${f.mediaType}/${f.tmdbId}`) || '/'}>
                        <span className="rx-poster">
                          {src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={src} alt="" width={342} height={513} loading="lazy" decoding="async" />
                          ) : (
                            <span className="rx-poster-missing">{f.title}</span>
                          )}
                        </span>
                        <span className="rx-cap">{f.title}</span>
                        <span className="rx-cap-sub">{countLabel(f.count)}</span>
                      </a>
                    </li>
                  );
                })}
          </ul>
        )}
      </section>

      {/* ── Seven ways titles connect ── */}
      <section className="rx-section" aria-labelledby="rx-ways-h">
        <h2 id="rx-ways-h" className="rx-h2">{t('how.heading')}</h2>
        <p className="rx-ways-note">{t('how.note')}</p>
        <ul className="rx-ways">
          {REL_ORDER.map((k) => {
            const n = perType.get(k)?.size;
            return (
              <li key={k} className="rx-tile rx-way" style={{ '--c': REL_VAR[k] } as React.CSSProperties}>
                <h3 className="rx-way-name">
                  <span className="rx-dot" aria-hidden="true" />
                  {t(`how.${k}.name`)}
                </h3>
                <p className="rx-way-text">{t(`how.${k}.text`)}</p>
                {/* no number until the data is in; none at all if it failed (no fake count) */}
                <p className="rx-way-count" aria-live="polite">{films.state === 'ok' ? countLabel(n ?? 0) : '\u00a0'}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ── Every title in the library ── */}
      <section className="rx-section" aria-labelledby="rx-all-h">
        <h2 id="rx-all-h" className="rx-h2">{t('index.heading')}</h2>
        {rows.state === 'error' ? (
          <div style={{ marginTop: 16 }}><ErrorState onRetry={retryRows} /></div>
        ) : (
          <>
            <p className="rx-h2-sub">{rows.state === 'ok' ? t('index.sub', { n: fmt(rows.data.length) }) : '\u00a0'}</p>
            <div className={one ? 'rx-az rx-az1' : 'rx-az'} role="group" aria-label={t('rx.az')}>
              {LETTERS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={l === current}
                  aria-label={
                    // ONE_DOMAIN (Uli M12): the count per letter in the name and on hover
                    one && byLetter.has(l) ? letterCount(l) : t('rx.az.letter', { l })
                  }
                  title={one && byLetter.has(l) ? letterCount(l) : undefined}
                  disabled={rows.state !== 'ok' || !byLetter.has(l)}
                  onClick={() => setLetter(l)}
                >
                  {l}
                </button>
              ))}
            </div>
            <ul className="rx-titles" aria-live="polite" aria-busy={rows.state === 'loading' || undefined}>
              {rows.state === 'loading'
                ? Array.from({ length: 8 }, (_, i) => (
                    <li key={i}><span className="rx-skel" style={{ display: 'block', height: 20, margin: '12px 0', width: '60%' }} /></li>
                  ))
                : list.map((r) => (
                    <li key={`${r[1]}-${r[0]}`} data-dim={r[4] === 0 ? '' : undefined}>
                      <a href={portalPath(`/${r[1]}/${r[0]}`) || '/'}>
                        <span>{r[2]}</span>
                        {r[4] === 0 && <small>{t('index.nomap')}</small>}
                      </a>
                    </li>
                  ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
