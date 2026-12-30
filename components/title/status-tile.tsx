/**
 * Title page status tile primitives (TITLE-PAGE.md "Status tile", Figma section 149:4767; copy §16.1).
 * Every state block on /title/{type}/{id} is: chip, one line, an action row (D16.1). The state blocks
 * themselves (signed out, signed in) are built from these parts; nothing here fetches or decides state.
 *
 *  - StatusTile: shelf fill, radius 8, padding 24 (>=768) / 16 (<768), max 560 wide. Same tile at every
 *    width (Dimas M4).
 *  - StatusChip: one controlled-vocabulary label per state, with its own icon. Partly ready has a
 *    half-filled circle, not the Ready check, so it does not read as done (Uli m8). Labels reuse the
 *    quick-look keys (hub.status.*, hub.ql.*), so the page and the quick-look never disagree.
 *  - StatusLine: the one muted line under the chip.
 *  - ActionRow: stacked full width below 768, a wrapping row from 768 (S7). Text buttons have 0 side
 *    padding, so they sit flush left in the row.
 *  - tpBtn(kind): the 48px button classes for the row (Primary orange, Secondary lifted, Text).
 *  - ChipSkeleton / ActionSkeleton: the checking state (a chip and a button-height placeholder, no
 *    button that could flash first).
 * Styles: status-tile.css (tp-* classes, unlayered, on the rq-* tokens of the guest root).
 */
'use client';

import {
  Ban,
  BellRing,
  CalendarDays,
  Check,
  CircleAlert,
  CircleX,
  Clock,
  Contrast,
  Download,
  Hourglass,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { cn } from '@/lib/utils';
import './status-tile.css';

export type TitleChipState =
  | 'ready' // Ready to watch
  | 'partly' // Partly ready (series, some episodes)
  | 'requested' // Requested (waiting for review)
  | 'approved' // Approved (waiting its turn to download)
  | 'downloading' // Downloading
  | 'declined' // Declined (requester only)
  | 'delayed' // Delayed (failed, requester only)
  | 'none' // Not on Surflix yet (text only)
  | 'soon' // Coming soon (unreleased)
  | 'account' // Account needed (signed out, on Surflix)
  | 'houseRule' // We can't add this one
  | 'following'; // Notified about

type ChipTone = 'ready' | 'problem' | 'neutral' | 'quiet';

const CHIPS: Record<TitleChipState, { key: string; icon: LucideIcon | null; tone: ChipTone }> = {
  ready: { key: 'hub.status.AVAILABLE', icon: Check, tone: 'ready' },
  partly: { key: 'hub.status.PARTIALLY_AVAILABLE', icon: Contrast, tone: 'ready' },
  requested: { key: 'hub.status.PENDING_ADMIN', icon: Clock, tone: 'neutral' },
  approved: { key: 'hub.status.APPROVED', icon: Hourglass, tone: 'neutral' },
  downloading: { key: 'hub.status.PROCESSING', icon: Download, tone: 'neutral' },
  declined: { key: 'hub.status.REJECTED', icon: CircleX, tone: 'problem' },
  delayed: { key: 'hub.status.FAILED', icon: CircleAlert, tone: 'problem' },
  none: { key: 'hub.ql.missing.title', icon: null, tone: 'quiet' },
  soon: { key: 'hub.home3.soon', icon: CalendarDays, tone: 'neutral' },
  account: { key: 'hub.ql.chip.account', icon: Lock, tone: 'neutral' },
  houseRule: { key: 'hub.form.houseRuleBlocked.title', icon: Ban, tone: 'neutral' },
  following: { key: 'hub.title.following.chip', icon: BellRing, tone: 'neutral' },
};

/** The chip for a Surflix request status (PENDING_ADMIN … FAILED); unknown or empty -> 'none'. */
export function chipForRequestStatus(status: string | null | undefined): TitleChipState {
  switch (status) {
    case 'PENDING_ADMIN':
      return 'requested';
    case 'APPROVED':
    case 'ON_SCHEDULE':
      return 'approved';
    case 'PROCESSING':
      return 'downloading';
    case 'PARTIALLY_AVAILABLE':
      return 'partly';
    case 'AVAILABLE':
      return 'ready';
    case 'REJECTED':
      return 'declined';
    case 'FAILED':
      return 'delayed';
    default:
      return 'none';
  }
}

export function StatusTile({
  children,
  busy,
  className,
  ...rest
}: {
  children: React.ReactNode;
  /** true while the state is being checked (aria-busy) */
  busy?: boolean;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  return (
    <div {...rest} className={cn('tp-status', className)} aria-busy={busy || undefined}>
      {children}
    </div>
  );
}

export function StatusChip({ state, className }: { state: TitleChipState; className?: string }) {
  const { t } = useLang();
  const { key, icon: Icon, tone } = CHIPS[state];
  return (
    <span className={cn('tp-chip', `tp-chip--${tone}`, className)} data-state={state}>
      {Icon && <Icon className="tp-chip-icon" aria-hidden="true" />}
      {t(key)}
    </span>
  );
}

export function StatusLine({ children, id, className }: { children: React.ReactNode; id?: string; className?: string }) {
  return (
    <p id={id} className={cn('tp-status-line', className)}>
      {children}
    </p>
  );
}

export function ActionRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('tp-actions', className)}>{children}</div>;
}

export type TitleButtonKind = 'primary' | 'secondary' | 'text';

/** classes for a button or link in the action row: `<a className={tpBtn('primary')}>` */
export function tpBtn(kind: TitleButtonKind, className?: string): string {
  return cn('tp-btn', `tp-btn--${kind}`, className);
}

/** checking state: a chip-sized block (screen-reader text belongs to the caller, e.g. hub.title.checking) */
export function ChipSkeleton() {
  return <span className="tp-skel tp-skel--chip" aria-hidden="true" />;
}

/** checking state: a button-height placeholder, so the layout does not jump when the real button lands */
export function ActionSkeleton() {
  return <span className="tp-skel tp-skel--btn" aria-hidden="true" />;
}
