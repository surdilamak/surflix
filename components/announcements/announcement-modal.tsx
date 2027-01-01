/**
 * Announcement pop-up (ADMIN-DIRECTION §4.2). Two wrappers around one card:
 *  - AnnouncementModal: the live one, a native <dialog> opened with showModal() (top layer, the page behind is
 *    inert, Esc = cancel). Focus goes to the title, Tab stays in the card, focus returns on close, the page scroll is
 *    locked without a jump. Any close (✕, Esc, scrim, Close / Got it, the link) dismisses its key for good.
 *  - AnnouncementModalInline: the admin preview's copy, drawn inside the preview frame with its own scrim; it never
 *    opens over the admin page and stores nothing.
 * The buttons are never orange (owner decision 2027-01-01): the link goes somewhere, Close acknowledges.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, X } from 'lucide-react';
import type { PublicAnnouncement } from '@/lib/announcements';
import { translate, type Lang } from '@/lib/i18n';
import './announcements.css';

export type ModalItem = Pick<PublicAnnouncement, 'key' | 'title' | 'body' | 'cta' | 'image'>;

function Card({
  item,
  lang,
  idBase,
  skipImage,
  onClose,
  preview,
}: {
  item: ModalItem;
  lang: Lang;
  idBase: string;
  skipImage?: boolean;
  onClose: () => void;
  preview?: boolean;
}) {
  const t = (k: string) => translate(lang, k);
  const [loaded, setLoaded] = useState(false);
  const img = !skipImage && item.image ? item.image : null;
  const Arrow = item.cta?.external ? ArrowUpRight : ArrowRight;
  return (
    <div className="ann-card" data-image={img ? '' : undefined} onClick={(e) => e.stopPropagation()}>
      {img && (
        <div className="ann-media">
          {/* eslint-disable-next-line @next/next/no-img-element -- already a 1600px WebP from our own endpoint; sizes below picks nothing smaller, so next/image would only add a hop */}
          <img
            src={img.url}
            alt={img.alt}
            width={1600}
            height={900}
            decoding="async"
            data-loaded={loaded ? '' : undefined}
            onLoad={() => setLoaded(true)}
            ref={(el) => {
              if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true);
            }}
          />
        </div>
      )}
      <button type="button" className="ann-close" aria-label={t('hub.ann.modal.close')} onClick={onClose}>
        <X aria-hidden="true" />
      </button>
      <div className="ann-scroll">
        <h2 id={`${idBase}-t`} className="t-heading ann-title" tabIndex={-1}>
          {item.title}
        </h2>
        {item.body && (
          <p id={`${idBase}-b`} className="t-body ann-body">
            {item.body}
          </p>
        )}
      </div>
      <div className="ann-actions">
        {item.cta ? (
          <>
            <a
              className="btn btn--secondary btn--lg"
              href={item.cta.url}
              {...(item.cta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              onClick={(e) => {
                if (preview) e.preventDefault();
                onClose();
              }}
            >
              {item.cta.label}
              {item.cta.external && <span className="ann-sr">, {t('hub.ann.newTab')}</span>}
              <Arrow aria-hidden="true" width={16} height={16} />
            </a>
            <button type="button" className="btn btn--quiet" onClick={onClose}>
              {t('hub.ann.close')}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--secondary btn--lg" onClick={onClose}>
            {t('hub.ann.gotIt')}
          </button>
        )}
      </div>
    </div>
  );
}

/** Save-Data or a 2g connection: the pop-up shows without its picture (§4.2 item 5). */
function skipImages(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType ?? ''));
}

export function AnnouncementModal({ item, lang, onClosed }: { item: ModalItem; lang: Lang; onClosed: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const closing = useRef(false);
  const [skip] = useState(() => (typeof navigator !== 'undefined' ? skipImages() : false));
  const idBase = `ann-${item.key.replace(/[^a-z0-9]/gi, '')}`;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    back.current = document.activeElement as HTMLElement | null;
    // scroll lock without a jump: hold the scrollbar's width as padding while the page cannot scroll
    const root = document.documentElement;
    const gap = window.innerWidth - root.clientWidth;
    const prev = { overflow: root.style.overflow, pad: root.style.paddingRight };
    root.style.overflow = 'hidden';
    if (gap > 0) root.style.paddingRight = `${gap}px`;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>('.ann-title')?.focus();
    return () => {
      root.style.overflow = prev.overflow;
      root.style.paddingRight = prev.pad;
    };
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    const d = ref.current;
    const done = () => {
      d?.close();
      onClosed();
      back.current?.focus?.({ preventScroll: true });
    };
    if (!d || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return window.setTimeout(done, d ? 120 : 0);
    d.dataset.leaving = '';
    window.setTimeout(done, 170);
  }

  return (
    <dialog
      ref={ref}
      className="ann-dialog"
      aria-labelledby={`${idBase}-t`}
      aria-describedby={item.body ? `${idBase}-b` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // a click on the dialog itself (outside the card) is the scrim
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <Card item={item} lang={lang} idBase={idBase} skipImage={skip} onClose={close} />
    </dialog>
  );
}

/** Preview copy: inside its frame, shown at once; ✕ and the buttons hide it visually (`onClose`), nothing is stored. */
export function AnnouncementModalInline({ item, lang, onClose }: { item: ModalItem; lang: Lang; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const idBase = 'ann-preview';
  const close = () => {
    setLeaving(true);
    window.setTimeout(onClose, 170);
  };
  return (
    <div className="ann-inline" data-leaving={leaving ? '' : undefined} onClick={close} role="dialog" aria-modal="false" aria-labelledby={`${idBase}-t`}>
      <Card item={item} lang={lang} idBase={idBase} onClose={close} preview />
    </div>
  );
}
