'use client';

/**
 * Reveal on scroll (.geeky/design/MOTION.md §7). Mount <Reveal /> once on a page that marks blocks with
 * `data-reveal`; children marked `data-reveal-item` rise with a 60ms stagger, capped at index 5.
 *
 * - One shared IntersectionObserver for the whole document (threshold .15, rootMargin 0 0 -10% 0).
 * - It sets `data-in` on a block and unobserves it: a reveal happens once.
 * - A block already in view when it is first seen gets `data-instant` too, so it shows with no animation
 *   (the load sequence owns the first screen).
 * - The hidden start state lives in app/globals.css and applies only under `html[data-js-reveal]`, which an
 *   inline script in app/layout.tsx sets. Without JS everything is visible; this component hides nothing.
 *
 * It rescans on every client navigation, and skips blocks it has already seen.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const STAGGER_CAP = 5;

let observer: IntersectionObserver | null = null;
const seen = new WeakSet<Element>();
const watching = new Set<Element>();

function getObserver(): IntersectionObserver {
  if (observer) return observer;
  observer = new IntersectionObserver(
    (entries, io) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.in = '';
        io.unobserve(entry.target);
        watching.delete(entry.target);
      }
    },
    { threshold: 0.15, rootMargin: '0px 0px -10% 0px' },
  );
  return observer;
}

/** Stop watching blocks that left the DOM (a client navigation away), so they can be collected. */
function prune() {
  if (!observer) return;
  for (const el of watching) {
    if (el.isConnected) continue;
    observer.unobserve(el);
    watching.delete(el);
  }
}

/** Number the items so the CSS stagger has an index; an index the author already set is kept. */
function indexItems(block: HTMLElement) {
  const items = block.querySelectorAll<HTMLElement>('[data-reveal-item]');
  items.forEach((item, i) => {
    if (!item.style.getPropertyValue('--i')) item.style.setProperty('--i', String(Math.min(i, STAGGER_CAP)));
  });
}

function scan() {
  if (typeof IntersectionObserver === 'undefined') {
    // Very old browsers: show everything rather than leave it hidden.
    document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
      el.dataset.instant = '';
      el.dataset.in = '';
    });
    return;
  }
  const io = getObserver();
  const vh = window.innerHeight;
  document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (el.dataset.in !== undefined) return;
    indexItems(el);
    const r = el.getBoundingClientRect();
    // Same line as the observer's rootMargin: in view = top above 90% of the viewport and not scrolled past.
    if (r.top < vh * 0.9 && r.bottom > 0) {
      el.dataset.instant = '';
      el.dataset.in = '';
    } else {
      io.observe(el);
      watching.add(el);
    }
  });
}

export function Reveal() {
  const pathname = usePathname();
  useEffect(() => {
    scan();
    return prune;
  }, [pathname]);
  return null;
}
