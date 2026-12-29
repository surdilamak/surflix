/**
 * Filter chip (IA stage 2, Browse): a text toggle, never an icon. Off = `surface`; on = ink on
 * `raised-hover` with a 16px check (REVAMP-REVIEW B7: no bright "All" chip). Optional count.
 * Styles: `.rq2-fchip*` in app/(guest)/request.css.
 */
'use client';

import { Icons } from './icons';
import { cn } from '@/lib/utils';

interface FilterChipProps {
  label: string;
  on: boolean;
  onToggle: () => void;
  count?: number;
  disabled?: boolean;
  className?: string;
}

export function FilterChip({ label, on, onToggle, count, disabled, className }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onToggle}
      className={cn('rq2-fchip', on && 'rq2-fchip--on', className)}
    >
      {on && <Icons.Check className="rq2-fchip-icon" aria-hidden="true" />}
      <span>{label}</span>
      {count !== undefined && <span className="rq2-fchip-count">{count}</span>}
    </button>
  );
}
