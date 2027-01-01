/**
 * Announcement banner (ADMIN-DIRECTION §4.1): a quiet strip under the site bar. Server-rendered with the page (the
 * layout passes the item), so it never shifts the page in after paint. ✕ dismisses it for good on this browser
 * (cookie, lib/announcement-dismissal.ts); the link does not. Also drawn by the admin editor's preview (`preview`:
 * nothing is stored and focus stays put).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Megaphone, X } from 'lucide-react';
import type { PublicAnnouncement } from '@/lib/announcements';
import { translate, type Lang } from '@/lib/i18n';
import { dismissAnnouncement } from '@/lib/announcement-dismissal';
import './announcements.css';

export type BannerItem = Pick<PublicAnnouncement, 'key' | 'title' | 'body' | 'cta'>;

export function AnnouncementBanner({
  item,
  lang,
  float = false,
  preview = false,
  onGone,
}: {
  item: BannerItem;
  lang: Lang;
  /** over a hero: absolute under the bar, with the bar's glass skin */
  float?: boolean;
  /** the admin preview: stores nothing, does not move focus */
  preview?: boolean;
  onGone?: () => void;
}) {
  const t = (k: string) => translate(lang, k);
  const ref = useRef<HTMLElement>(null);
  const [gone, setGone] = useState(false);

  // floating over a hero: the page needs the banner's real height (--ann-h) to keep the title clear of it
  useEffect(() => {
    const el = ref.current;
    if (!float || preview || !el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--ann-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--ann-h');
    };
  }, [float, preview, gone]);

  function dismiss() {
    if (!preview) dismissAnnouncement(item.key);
    const el = ref.current;
    const finish = () => {
      setGone(true);
      onGone?.();
      if (!preview) {
        // focus goes to the page's title, not to <body> (§4.1 a11y)
        const h1 = document.querySelector<HTMLElement>('#content h1, main h1, h1');
        if (h1) {
          if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
          h1.focus({ preventScroll: true });
        }
      }
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduce) return finish();
    // collapse the height to 0 and fade over --dur-exit; the content below moves up once
    el.style.height = `${el.offsetHeight}px`;
    void el.offsetHeight;
    el.dataset.leaving = '';
    el.style.height = '0px';
    el.style.minHeight = '0px';
    const slot = el.parentElement;
    if (slot && !float) slot.style.transition = 'padding var(--dur-exit) var(--ease-in)';
    if (slot && !float) slot.style.paddingTop = '0px';
    window.setTimeout(finish, 180);
  }

  if (gone) return null;
  const name = `${t('hub.ann.region')}: ${item.title}${item.body ? `. ${item.body}` : ''}`;
  const Arrow = item.cta?.external ? ArrowUpRight : ArrowRight;

  return (
    <div className={`ann-slot${float ? ' ann-slot--float' : ''}${preview ? ' ann-slot--preview' : ''}`}>
      <section ref={ref} className="ann-bar" role="region" aria-label={name} data-ann-key={item.key}>
        <Megaphone className="ann-bar-icon" aria-hidden="true" />
        <p className="ann-bar-text" title={item.body ? `${item.title}. ${item.body}` : item.title}>
          <span className="ann-bar-title">{item.title}</span>
          <span className="ann-bar-body">{item.body}</span>
        </p>
        {item.cta && (
          <a
            className="btn btn--quiet ann-bar-cta"
            href={item.cta.url}
            {...(item.cta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            {...(preview ? { onClick: (e: React.MouseEvent) => e.preventDefault() } : {})}
          >
            {item.cta.label}
            {item.cta.external && <span className="ann-sr">, {t('hub.ann.newTab')}</span>}
            <Arrow aria-hidden="true" />
          </a>
        )}
        <button type="button" className="ann-x" aria-label={t('hub.ann.dismiss')} onClick={dismiss}>
          <X aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
