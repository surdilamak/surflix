/**
 * Toast — center horizontal, top-anchored, both mobile & desktop
 *
 * Position: top center via flex container (no left-1/2 + transform)
 * Animation: slide down from top + fade
 * The wrapper is a live region (role="status") that is always mounted, so screen readers announce the
 * message when it appears. An optional action link ("Track it") sits at the end of the toast.
 * Phones: the toast sits at the bottom of the screen (class rq-toast-wrap in request.css), so it never
 * covers the sticky bar (Arka D4). The timer pauses while the toast is hovered or has focus, so a
 * keyboard or screen-reader user can reach the action link (WCAG 2.2.1, Raka S3).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Icons } from './icons';
import { cn } from '@/lib/utils';

interface ToastProps {
  message: string;
  variant?: 'success' | 'error' | 'info';
  open: boolean;
  onClose: () => void;
  duration?: number;
  /** optional link at the end of the toast, e.g. "Track it" -> /requests */
  action?: { label: string; href: string };
}

export function Toast({
  message,
  variant = 'success',
  open,
  onClose,
  duration = 4000,
  action,
}: ToastProps) {
  const [paused, setPaused] = useState(false);
  const hovered = useRef(false);
  const focused = useRef(false);
  // time left before the toast closes; reset for every new message, kept across a pause
  const left = useRef(duration);
  useEffect(() => {
    left.current = duration;
    hovered.current = false;
    focused.current = false;
    setPaused(false);
  }, [open, message, duration]);

  useEffect(() => {
    if (!open || duration <= 0 || paused) return;
    const started = Date.now();
    const t = setTimeout(onClose, Math.max(0, left.current));
    return () => {
      clearTimeout(t);
      left.current -= Date.now() - started;
    };
  }, [open, duration, onClose, paused, message]);

  const syncPause = () => setPaused(hovered.current || focused.current);

  // phones show the toast at the bottom, so it rises from below; desktop drops from the top
  const reduce = useReducedMotion();
  const [fromBelow, setFromBelow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setFromBelow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const hiddenState = reduce ? { opacity: 0 } : { y: fromBelow ? 50 : -50, opacity: 0, scale: 0.95 };

  const icon = {
    success: <Icons.CheckCircle2 className="h-4 w-4 text-rq-green" />,
    error: <Icons.XCircle className="h-4 w-4 text-[#ff6961]" />,
    info: <Icons.Info className="h-4 w-4 text-ios-cyan" />,
  }[variant];

  return (
    <div
      role="status"
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className="rq-toast-wrap pointer-events-none fixed inset-x-0 top-4 z-200 flex justify-center px-4"
    >
      <AnimatePresence>
        {open && (
          <motion.div
            initial={hiddenState}
            animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1, scale: 1 }}
            exit={hiddenState}
            transition={reduce ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 350 }}
            onMouseEnter={() => {
              hovered.current = true;
              syncPause();
            }}
            onMouseLeave={() => {
              hovered.current = false;
              syncPause();
            }}
            onFocus={() => {
              focused.current = true;
              syncPause();
            }}
            onBlur={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              focused.current = false;
              syncPause();
            }}
            className={cn(
              'pointer-events-auto flex max-w-xl items-center gap-2.5 rounded-rq bg-rq-raised py-1 pl-4',
              action ? 'pr-1' : 'pr-4'
            )}
          >
            <span className="shrink-0" aria-hidden="true">{icon}</span>
            <span className="rq-small py-2 font-medium text-white">{message}</span>
            {action && (
              <Link href={action.href} className="rq-btn rq-btn-primary ml-1 min-h-11 shrink-0 whitespace-nowrap px-4!">
                {action.label}
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
