/**
 * SagaTrack: a saga's titles in story order, drawn as a route (owner feedback, Explore round 2).
 *
 *   [poster] [poster] [poster] [pos…fade   [ +8  ]
 *     (1)──›──(2)──›──(3)──›──(4)─ ─ ─ ─ ─ ─ ─ ─ ▸
 *
 * - A continuous 2px track runs under the posters through numbered nodes (1, 2, 3…), with a chevron on every
 *   segment pointing start -> end. Line and chevrons are --c-muted (7.1:1 on the surface, 6.2:1 on raised), nodes
 *   are white discs with dark numbers.
 * - The lane keeps its behaviour: it clips with a right-edge fade when titles are cut (and scrolls with snap where
 *   the caller lets it, `scroll`).
 * - The end cap "+N more" sits after the lane, the track running into it dashed and ending in an arrowhead. N is
 *   the number of titles after the last one fully in view (measured; it follows the scroll), so it is never a
 *   guess. When every title is in view there is no cap and the last node is drawn as the end (a ring).
 * - No motion at all, so nothing to turn off for reduced motion.
 * Colours come from the :root --c-* tokens, so it renders the same in the Request Hub and the Reference roots.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import './saga-track.css';

export interface TrackItem {
  key: string;
  title: string;
  /** poster URL; without one the slot shows `missing` (or the title) on the raised colour */
  src?: string | null;
  missing?: string;
}

export function SagaTrack({
  items,
  total,
  label,
  hidden = false,
  scroll = false,
  eager = false,
  className = '',
}: {
  items: TrackItem[];
  /** titles in the whole saga; more than items.length when the caller sent only the first ones */
  total: number;
  /** accessible name of the list (ignored when hidden) */
  label?: string;
  /** decorative: the surrounding link already names the saga (the saga index cards) */
  hidden?: boolean;
  /** a horizontal snap scroller instead of a clipped lane */
  scroll?: boolean;
  eager?: boolean;
  className?: string;
}) {
  const { t } = useLang();
  const laneRef = useRef<HTMLOListElement>(null);
  const [over, setOver] = useState(false);
  // scrolled all the way (scroll lanes): the fade comes off and every title counts as seen
  const [atEnd, setAtEnd] = useState(false);
  // index + 1 of the last title fully in view; null until measured (the cap's number stays hidden until then)
  const [seen, setSeen] = useState<number | null>(null);

  useEffect(() => {
    const el = laneRef.current;
    if (!el) return;
    const check = () => {
      const o = el.scrollWidth > el.clientWidth + 1;
      const end = o && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setOver(o);
      setAtEnd(end);
      if (!o || end) {
        setSeen(el.children.length);
        return;
      }
      const box = el.getBoundingClientRect();
      const fade = 24; // a title under the last 24px of the fade does not count as seen
      let last = 0;
      Array.from(el.children).forEach((li, i) => {
        const r = li.getBoundingClientRect();
        if (r.right <= box.right - fade + 0.5 && r.left >= box.left - 0.5) last = i + 1;
      });
      setSeen(last);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    el.addEventListener('scroll', check, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', check);
    };
  }, [items.length]);

  const more = Math.max(0, total - (seen ?? items.length));
  const cap = over || total > items.length;

  return (
    <div className={`st ${scroll ? 'st--scroll' : ''} ${className}`} data-end={cap ? undefined : ''} aria-hidden={hidden || undefined}>
      <ol
        ref={laneRef}
        className="st-lane"
        data-overflow={over && !atEnd ? '' : undefined}
        aria-label={hidden ? undefined : label}
        // a decorative scroller must not become a tab stop (Chrome makes scrollers without focusable children
        // keyboard-focusable); the surrounding link is the keyboard path
        tabIndex={hidden && scroll ? -1 : undefined}
      >
        {items.map((it, i) => (
          <li key={it.key} className="st-step">
            <span className="st-poster">
              {it.src ? (
                // Jellyfin images come from the media host, outside next/image's config; the slot's fixed 2:3 box
                // reserves the space, so nothing shifts while it loads.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" />
              ) : (
                <span className="st-ghost">{it.missing ?? it.title}</span>
              )}
            </span>
            <span className="st-node" aria-hidden="true">
              <span className="st-dot">{i + 1}</span>
            </span>
            {!hidden && <span className="sr-only">{`${i + 1}. ${it.title}`}</span>}
          </li>
        ))}
      </ol>
      {cap && (
        <div className="st-end" aria-hidden="true">
          <span className="st-more" data-ready={seen != null && more > 0 ? '' : undefined}>
            <span className="st-more-n">+{more}</span>
            <span className="st-more-l">{t('hub.saga.more')}</span>
          </span>
          <span className="st-node st-node--end">
            <span className="st-arrow" />
          </span>
        </div>
      )}
      {!hidden && total > items.length && <span className="sr-only">{t('hub.saga.moreSr', { n: total - items.length })}</span>}
    </div>
  );
}
