/**
 * RefSheet: the Reference bottom sheet, shared by Watch order (saga-stage.tsx) and the film map
 * (connection-graph.tsx). Both show their side panel as this sheet below 1024px.
 *
 * Built on HubDialog (native <dialog> + showModal()): the modal role, focus trap, inert page, Esc, scrim
 * click and scroll lock come from there. This adds the look (`.rx-ssheet` in app/referensi/ref-v2.css:
 * flush to the bottom, safe-area padding, slide in, no slide under reduced motion), a 44px close button
 * and a drag handle: swipe down more than SWIPE_CLOSE px to close, a shorter drag snaps back.
 */
'use client';

import { useRef } from 'react';
import { X } from 'lucide-react';
import { HubDialog } from '@/components/ui/hub-dialog';

/** swipe-down distance (px) on the sheet handle that closes the sheet */
export const SWIPE_CLOSE = 72;

/** the width below which the Reference side panels become this sheet (where they stop floating) */
export const SHEET_QUERY = '(max-width: 1023px)';

interface RefSheetProps {
  open: boolean;
  onClose: () => void;
  /** id of the sheet's heading */
  labelledBy: string;
  /** aria-label of the close button */
  closeLabel: string;
  /** where focus returns on close (a tap on iOS does not focus the tapped element) */
  opener?: React.RefObject<HTMLElement | null>;
  /** extra class on the dialog, for surface-specific content rules */
  className?: string;
  children: React.ReactNode;
}

export function RefSheet({ open, onClose, labelledBy, closeLabel, opener, className, children }: RefSheetProps) {
  return (
    <HubDialog open={open} onClose={onClose} labelledBy={labelledBy} className={className ? `rx-ssheet ${className}` : 'rx-ssheet'} opener={opener}>
      <SheetHandle onClose={onClose} />
      <button type="button" className="rx-ssheet-close" onClick={onClose} aria-label={closeLabel}>
        <X aria-hidden="true" />
      </button>
      {children}
    </HubDialog>
  );
}

/**
 * The sheet's drag handle: swipe it down to close (pointer events, so mouse and touch both work). The dialog
 * follows the finger; past SWIPE_CLOSE it closes, otherwise it snaps back. Reduced motion: no snap animation.
 */
function SheetHandle({ onClose }: { onClose: () => void }) {
  const start = useRef<{ y: number; id: number } | null>(null);
  const sheet = (el: HTMLElement) => el.closest('dialog') as HTMLElement | null;
  return (
    <div
      className="rx-ssheet-handle"
      aria-hidden="true"
      onPointerDown={(ev) => {
        start.current = { y: ev.clientY, id: ev.pointerId };
        ev.currentTarget.setPointerCapture(ev.pointerId);
        const d = sheet(ev.currentTarget);
        if (d) d.style.transition = 'none';
      }}
      onPointerMove={(ev) => {
        const s0 = start.current;
        if (!s0 || s0.id !== ev.pointerId) return;
        const d = sheet(ev.currentTarget);
        if (d) d.style.transform = `translateY(${Math.max(0, ev.clientY - s0.y)}px)`;
      }}
      onPointerUp={(ev) => {
        const s0 = start.current;
        start.current = null;
        const d = sheet(ev.currentTarget);
        if (!s0 || !d) return;
        const dy = ev.clientY - s0.y;
        d.style.transition = '';
        d.style.transform = '';
        if (dy > SWIPE_CLOSE) onClose();
      }}
      onPointerCancel={(ev) => {
        start.current = null;
        const d = sheet(ev.currentTarget);
        if (d) {
          d.style.transition = '';
          d.style.transform = '';
        }
      }}
    >
      <span />
    </div>
  );
}
