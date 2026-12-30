/**
 * Watch order strip (TITLE-PAGE.md "Watch order", ruling 6, Uli m9): "Part of {saga} · n of m" with the saga
 * linked to the watch order at this title, then up to 5 posters 120x180, captioned "{n} · {title}" and the
 * year. The caption is clamped to 2 lines and the year line to 1, so every year sits on one baseline (Dimas
 * MF2); the full "{n} · {title}" stays in the DOM (the accessible name) and in `title` for a hover tooltip.
 * The current poster has a 2px ink outline and its second line reads "You are here". The strip scrolls
 * sideways when it does not fit (390) and snaps to poster starts there (QA L6), so the left edge always shows a
 * whole poster; the current poster is scrolled into view once, horizontally only, on a snap point.
 * Entries that are not on Surflix use the placeholder poster and are not links.
 * A client component only for that one scroll effect; everything else is static.
 */
'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { translate, type Lang } from '@/lib/i18n';
import type { SagaStrip as Saga, TitleType } from '@/lib/title-page-types';
import { sagaHref, TitlePoster } from './connection-row';

export function SagaStrip({
  saga,
  lang,
  type,
  tmdbId,
  jellyfinUrl,
}: {
  saga: Saga;
  lang: Lang;
  type: TitleType;
  tmdbId: number;
  jellyfinUrl: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // scroll the current poster into view the 'nearest' way (Dimas P3): only as far as needed, so it rests on
    // the scroll padding at an item edge instead of being centred. Done by hand, horizontally only:
    // scrollIntoView would also scroll the page to the strip.
    // QA L6: land on a snap point (an item start on the scroll padding), the first one at which the current
    // poster is whole, so the left edge never shows half a caption.
    const list = listRef.current;
    const here = list?.querySelector<HTMLElement>('[data-here]');
    if (!list || !here || list.scrollWidth <= list.clientWidth) return;
    const pad = parseFloat(getComputedStyle(list).scrollPaddingInlineStart) || 0;
    const box = list.getBoundingClientRect().left - list.scrollLeft;
    const startOf = (el: Element) => el.getBoundingClientRect().left - box;
    const end = startOf(here) + here.offsetWidth;
    const max = list.scrollWidth - list.clientWidth;
    const need = end - list.clientWidth + pad; // the smallest scroll that shows the current poster whole
    if (need <= 0) return;
    const snaps = [...list.children].map((li) => Math.max(0, startOf(li) - pad));
    const at = snaps.find((s) => s >= need - 0.5);
    list.scrollLeft = Math.min(max, at ?? max);
  }, []);

  // "Part of {name} · {n} of {total}": the saga name is a link, so split the sentence around it
  const [before, after = ''] = translate(lang, 'hub.title.saga', { n: saga.position, total: saga.total }).split('{name}');

  return (
    <>
      <p className="tp-saga-line">
        {before}
        <Link href={sagaHref(saga, type, tmdbId)} className="tp-saga-name">
          {saga.name}
        </Link>
        {after}
      </p>
      <ol ref={listRef} className="tp-saga" aria-label={saga.name}>
        {saga.around.map((e) => {
          const cap = (
            <>
              <TitlePoster type={e.type} jellyfinId={e.jellyfinId} jellyfinUrl={jellyfinUrl} width={120} height={180} className="tp-saga-poster" />
              <span className="tp-saga-cap">
                {e.n} · {e.title}
              </span>
              <span className="tp-saga-sub">{e.here ? translate(lang, 'hub.title.order.here') : e.year}</span>
            </>
          );
          const key = `${e.n}-${e.title}`;
          const full = `${e.n} · ${e.title}`;
          return (
            <li key={key} className="tp-saga-item" data-here={e.here ? '' : undefined} aria-current={e.here ? 'true' : undefined}>
              {!e.here && e.type && e.tmdbId ? (
                <Link href={`/title/${e.type}/${e.tmdbId}`} className="tp-saga-link" title={full}>
                  {cap}
                </Link>
              ) : (
                <span className="tp-saga-link" title={full}>
                  {cap}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
