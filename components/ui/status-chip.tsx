/**
 * Status chip (IA stage 2): one guest-facing status in the controlled vocabulary (NAMING §3.1).
 * Three tones only: ready (green, Ready to watch / Partly ready), problem (red, Declined / Delayed)
 * and a quiet neutral chip for everything in progress. "NONE" is the text-only "Not on Surflix".
 * Styles: `.rq2-chip*` in app/(guest)/request.css.
 */
'use client';

import { Icons } from './icons';
import { cn } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';

export type GuestStatus =
  | 'PENDING_ADMIN'
  | 'APPROVED'
  | 'ON_SCHEDULE'
  | 'PROCESSING'
  | 'PARTIALLY_AVAILABLE'
  | 'AVAILABLE'
  | 'REJECTED'
  | 'FAILED'
  | 'NONE';

export type StatusTone = 'ready' | 'problem' | 'progress' | 'none';

export function statusTone(status: GuestStatus): StatusTone {
  switch (status) {
    case 'AVAILABLE':
    case 'PARTIALLY_AVAILABLE':
      return 'ready';
    case 'REJECTED':
    case 'FAILED':
      return 'problem';
    case 'NONE':
      return 'none';
    default:
      return 'progress';
  }
}

interface StatusChipProps {
  status: GuestStatus;
  className?: string;
}

export function StatusChip({ status, className }: StatusChipProps) {
  const { t } = useLang();
  const tone = statusTone(status);
  return (
    <span className={cn('rq2-chip', `rq2-chip--${tone}`, className)}>
      {tone === 'ready' && <Icons.Check className="rq2-chip-icon" aria-hidden="true" />}
      {t(`hub.status.${status}`)}
    </span>
  );
}
