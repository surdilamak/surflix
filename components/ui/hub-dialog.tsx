/**
 * HubDialog: the one modal shell for the Request Hub (detail, request form, remark form).
 *
 * Built on the native <dialog> + showModal(), like the sign-in dialog in viewer-provider.tsx, so the
 * browser gives us the hard parts for free: role="dialog" + aria-modal, the top layer, a focus trap,
 * the inert page underneath, and Escape (the `cancel` event). We add: close on backdrop click, focus
 * return to the element that opened it, and a body scroll lock.
 *
 * `sheet` = bottom sheet on phones (< 768px), centered on larger screens.
 */
'use client';

import { useEffect, useRef } from 'react';

interface HubDialogProps {
  open: boolean;
  onClose: () => void;
  /** id of the element that names the dialog (its title) */
  labelledBy: string;
  size?: 'form' | 'wide';
  sheet?: boolean;
  /** replaces the rq-dialog classes, for surfaces that style their own dialog (the Watch order sheet) */
  className?: string;
  /** where focus returns on close; default is whatever had focus at open (a tap on iOS does not focus a button) */
  opener?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

export function HubDialog({ open, onClose, labelledBy, size = 'form', sheet = false, className, opener, children }: HubDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = opener?.current ?? (document.activeElement as HTMLElement | null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open, opener]);

  // scroll lock follows `open` alone, so it is always released (also under StrictMode's double effects)
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // return focus to the opener when the dialog closes
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      const el = returnTo.current;
      returnTo.current = null;
      // the opener may be gone (e.g. the detail modal closed before the request form opened)
      if (el && el.isConnected && typeof el.focus === 'function') el.focus();
    };
    d.addEventListener('close', onDialogClose);
    return () => d.removeEventListener('close', onDialogClose);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={className ?? `rq-dialog rq-dialog--${size}${sheet ? ' rq-dialog--sheet' : ''}`}
      onCancel={(e) => {
        // a nested dialog's cancel reaches here through React's tree: only the top dialog closes (QA m3)
        if (e.target !== e.currentTarget) return;
        // Escape: let React state drive the close so parents stay in sync
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // a click on the ::backdrop lands on the <dialog> element itself
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
