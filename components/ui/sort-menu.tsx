/**
 * Sort menu (IA stage 2, Browse): a chip with a chevron that opens a level-1 popover of options
 * (REVAMP-REVIEW B8). It lives as the last chip of a horizontally scrolling row, so the popover is
 * `position: fixed` from the chip's rect and is not clipped by the row's overflow. It closes on
 * Escape (focus returns to the chip), on an outside click, on scroll and on resize.
 * Styles: `.rq2-sort*` in app/(guest)/request.css.
 */
'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icons } from './icons';
import { cn } from '@/lib/utils';

export interface SortOption<T extends string> {
  value: T;
  label: string;
}

interface SortMenuProps<T extends string> {
  /** visible word before the value, e.g. "Sort" (also used in the accessible name) */
  label: string;
  value: T;
  options: SortOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  /** chip text when it should differ from the chosen option (e.g. "Genre" while "Any genre" is chosen) */
  chipLabel?: string;
}

export function SortMenu<T extends string>({ label, value, options, onChange, className, chipLabel }: SortMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = 224; // matches .rq2-sort-pop min-width
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos({ top: r.bottom + 8, left });
  }, []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const i = Math.max(0, options.findIndex((o) => o.value === value));
    // focus the chosen option once the popover is placed
    requestAnimationFrame(() => items.current[i]?.focus({ preventScroll: true }));
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as Node;
      if (!menu.current?.contains(tgt) && !btn.current?.contains(tgt)) close(false);
    };
    const onMove = () => close(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, options, value, place, close]);

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items.current.filter(Boolean) as HTMLButtonElement[];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    }
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn('rq2-fchip rq2-sort', open && 'rq2-sort--open', className)}
      >
        <span>{chipLabel ?? current?.label}</span>
        <Icons.ChevronDown className="rq2-sort-chev" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={label}
          className="rq2-sort-pop"
          style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
          onKeyDown={onMenuKey}
        >
          {options.map((o, i) => {
            const on = o.value === value;
            return (
              <button
                key={o.value}
                ref={(el) => {
                  items.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                tabIndex={-1}
                className={cn('rq2-sort-item', on && 'rq2-sort-item--on')}
                onClick={() => {
                  onChange(o.value);
                  close(true);
                }}
              >
                <span>{o.label}</span>
                {on && <Icons.Check className="rq2-sort-check" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
