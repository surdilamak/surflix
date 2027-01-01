/**
 * Small pieces shared by admin pages (ADMIN-DIRECTION §3): status pill, poster, page header, the three faces of a
 * fetch (loading, empty, error), the labelled field, and the ⋯ row menu.
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icons } from '@/components/ui/icons';
import type { Tone } from '@/lib/admin-format';

/** Status pill: words plus an 8px dot; colour lives only in the dot (`done` = a hollow ring). */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className="ad-status" data-tone={tone === 'neutral' ? undefined : tone}>{children}</span>;
}

/** A plain tag with no dot (relationship type, "Series"). */
export function Tag({ children }: { children: React.ReactNode }) {
  return <span className="ad-tag">{children}</span>;
}

export function Poster({ src, size = 'md', alt = '' }: { src?: string | null; size?: 'md' | 'lg'; alt?: string }) {
  return (
    <div className={size === 'lg' ? 'ad-poster ad-poster--lg' : 'ad-poster'}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" />
      ) : (
        <Icons.Film width={20} height={20} />
      )}
    </div>
  );
}

/** Page header: title (28) and meta line; actions at the right, at most one orange. */
export function PageHead({ title, sub, children, before }: { title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode; before?: React.ReactNode }) {
  return (
    <div className="ad-page-head">
      <div className="ad-page-head-text">
        {before}
        <h1 className="ad-h1">{title}</h1>
        {sub && <p className="ad-small ad-muted">{sub}</p>}
      </div>
      {children && <div className="ad-page-head-actions">{children}</div>}
    </div>
  );
}

/** "Still loading…" under a skeleton once it has waited 8 s, so a slow server is not mistaken for a freeze. */
function useSlow(ms = 8000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return slow;
}

export function Skeletons({ n = 3, h = 96, label = 'Loading' }: { n?: number; h?: number; label?: string }) {
  const slow = useSlow();
  return (
    <div className="grid gap-2" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="ad-skel" style={{ height: h }} aria-hidden="true" />
      ))}
      {slow && <p className="ad-micro ad-muted">Still loading…</p>}
    </div>
  );
}

/** Skeleton rows at the real 52px row height, for the body of an .ad-table. */
export function TableSkeleton({ rows = 8, label = 'Loading' }: { rows?: number; label?: string }) {
  const slow = useSlow();
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="ad-skel-row" aria-hidden="true">
          <i style={{ width: `${60 - (i % 3) * 12}%` }} />
        </div>
      ))}
      {slow && <p className="ad-micro ad-muted" style={{ padding: '8px 16px' }}>Still loading…</p>}
    </div>
  );
}

export function Empty({ icon = 'CheckCircle2', title, body, children }: { icon?: keyof typeof Icons; title: string; body?: string; children?: React.ReactNode }) {
  const Icon = Icons[icon];
  return (
    <div className="ad-tile ad-empty">
      <Icon width={28} height={28} style={{ margin: '0 auto 12px' }} aria-hidden="true" />
      <p className="ad-h2">{title}</p>
      {body && <p className="ad-small ad-muted" style={{ margin: '6px auto 0', maxWidth: '26rem' }}>{body}</p>}
      {children && <div style={{ marginTop: 16 }}>{children}</div>}
    </div>
  );
}

/** What went wrong with a fetch, for the inline error state. 0 = the network (offline or no answer). */
export interface LoadFail {
  status: number;
}

/** Inline error where the data would be (§3.6): "Couldn't load {things}. [Try again]" plus the status code. */
export function LoadError({ things, fail, onRetry, flush = false }: { things: string; fail: LoadFail; onRetry: () => void; flush?: boolean }) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div className={flush ? 'ad-state' : 'ad-tile ad-state'} role="alert">
      <p className="ad-state-line">
        <Icons.AlertCircle aria-hidden="true" style={{ color: 'var(--ad-red)' }} />
        {offline ? "You're offline. Reconnect and try again." : `Couldn't load ${things}.`}
      </p>
      {!offline && fail.status > 0 && <p className="ad-state-code">Error {fail.status}</p>}
      <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/**
 * Labelled field (§3.2): label above, optional tag, counter at the right of the label row, help below, an error
 * that replaces the help and is linked with aria-describedby. `children` gets the id and describedby props.
 */
export function Field({
  label,
  optional,
  help,
  error,
  warn,
  count,
  max,
  children,
  labelAside,
}: {
  label: React.ReactNode;
  optional?: boolean;
  help?: React.ReactNode;
  error?: string | null;
  warn?: React.ReactNode;
  count?: number;
  max?: number;
  labelAside?: React.ReactNode;
  children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => React.ReactNode;
}) {
  const id = useId();
  const helpId = `${id}-h`;
  const showHelp = !error && help;
  const describedBy = error || help || warn ? helpId : undefined;
  const over = max !== undefined && count !== undefined && count > max;
  const near = max !== undefined && count !== undefined && !over && count >= max * 0.9;
  return (
    <div className="ad-fld">
      <div className="ad-fld-head">
        <label htmlFor={id}>
          {label}
          {optional && <span className="ad-fld-opt">Optional</span>}
        </label>
        {max !== undefined && count !== undefined && (
          <span className="ad-fld-count" data-warn={near ? '' : undefined} data-over={over ? '' : undefined} aria-live={over ? 'polite' : undefined}>
            {count} / {max}
          </span>
        )}
        {labelAside}
      </div>
      {children({ id, 'aria-describedby': describedBy, ...(error ? { 'aria-invalid': true as const } : {}) })}
      <div id={helpId} style={{ display: 'grid', gap: 4 }}>
        {error ? (
          <p className="ad-fld-error">
            <Icons.AlertCircle aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {showHelp ? <p className="ad-fld-help">{help}</p> : null}
        {warn ? (
          <p className="ad-fld-warn">
            <Icons.Info aria-hidden="true" />
            {warn}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The ⋯ menu for a row or a header: a button that opens a small list; Esc and an outside click close it. */
export function RowMenu({ label, items, small = true }: { label: string; small?: boolean; items: Array<{ label: string; onSelect: () => void; danger?: boolean; icon?: React.ReactNode } | null | false> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('.ad-menu button')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const list = items.filter(Boolean) as Array<{ label: string; onSelect: () => void; danger?: boolean; icon?: React.ReactNode }>;
  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block', zIndex: open ? 5 : 1 }}>
      <button
        ref={btn}
        type="button"
        className={`btn btn--icon${small ? ' btn--sm' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icons.MoreHorizontal aria-hidden="true" />
      </button>
      {open && (
        <div className="ad-menu" role="menu">
          {list.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              data-danger={it.danger ? '' : undefined}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const SHORTCUTS: Array<[string[], string]> = [
  [['/'], 'Search'],
  [['j', 'k'], 'Next, previous'],
  [['x'], 'Select'],
  [['a'], 'Approve: press a again, or Enter, to confirm'],
  [['r'], 'Reject'],
  [['Esc'], 'Cancel an approve or reject you started'],
  [['e'], 'Edit'],
  [['?'], 'Show this list'],
];

/** The `?` dialog for lists with decisions (§3.5). `keys` limits the rows to the ones the page supports. */
export function ShortcutsDialog({ onClose, keys }: { onClose: () => void; keys?: string[] }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        if (e.key === 'Escape') onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      back?.focus?.();
    };
  }, [onClose]);
  const rows = SHORTCUTS.filter(([k]) => !keys || k.some((x) => keys.includes(x)));
  return (
    <div className="ad-modal" onClick={onClose}>
      <div className="ad-modal-card" role="dialog" aria-modal="true" aria-labelledby="ad-kbd-t" onClick={(e) => e.stopPropagation()}>
        <h2 id="ad-kbd-t" className="ad-h2">Keyboard shortcuts</h2>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 16px', margin: '16px 0 0', alignItems: 'center' }}>
          {rows.map(([k, what]) => (
            <div key={what} style={{ display: 'contents' }}>
              <dt>{k.map((x) => <kbd key={x} className="ad-kbd" style={{ marginRight: 4 }}>{x}</kbd>)}</dt>
              <dd className="ad-small" style={{ margin: 0 }}>{what}</dd>
            </div>
          ))}
        </dl>
        <p className="ad-micro ad-muted">Shortcuts are off while you type in a field.</p>
        <div className="ad-modal-actions">
          <button ref={ref} type="button" className="btn btn--secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Keyboard shortcuts for a list with decisions: ignored while focus is in a field or a dialog is open. */
export function useListKeys(on: boolean, handler: (key: string, e: KeyboardEvent) => void) {
  const h = useRef(handler);
  h.current = handler;
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      // a held key never acts twice (Raka M1): auto-repeat is ignored for every shortcut
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('.ad-modal, .ad-sheet, .ad-menu')) return;
      h.current(e.key, e);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on]);
}

/**
 * Two-step decisions from the keyboard (Kirana, after Raka M1): the first `a` / `r` only arms the focused card, the
 * same key again or Enter confirms, Esc or 3 s without an answer cancels. Moving (j / k) or focusing another card
 * cancels too, in the pages.
 */
export type Armed = { id: string; kind: 'approve' | 'reject' } | null;
export function useArm(ms = 3000): [Armed, (a: Armed) => void] {
  const [armed, setArmed] = useState<Armed>(null);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(null), ms);
    return () => window.clearTimeout(t);
  }, [armed, ms]);
  return [armed, setArmed];
}

/** The inline line under an armed card: "Press a again or Enter to approve · Esc cancels". */
export function ArmHint({ armed, what }: { armed: Armed; what?: string }) {
  return (
    <p className="ad-arm" role="status" aria-live="assertive">
      {armed ? (
        <>
          Press <kbd className="ad-kbd">{armed.kind === 'approve' ? 'a' : 'r'}</kbd> again or <kbd className="ad-kbd">Enter</kbd> to {armed.kind}
          {what ? ` ${what}` : ''} · <kbd className="ad-kbd">Esc</kbd> cancels
        </>
      ) : null}
    </p>
  );
}

/** Focus a list card (tabIndex -1) and bring it into view, respecting reduced motion. */
export function focusCard(domId: string) {
  const el = document.getElementById(domId);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * When the current card leaves the list (approved, rejected, or gone on a refresh), the card that now sits at the
 * same place becomes current, never the first one. Focus follows it when focus was on the card that left (it fell
 * back to <body>), so the keyboard path carries on where it was.
 */
export function useKeepPlace(ids: string[], current: string | null, setCurrent: (id: string | null) => void, domId: (id: string) => string) {
  const lastIndex = useRef(-1);
  const key = ids.join(' ');
  useEffect(() => {
    if (!current) return;
    const i = ids.indexOf(current);
    if (i >= 0) {
      lastIndex.current = i;
      return;
    }
    const next = ids.length ? ids[Math.min(Math.max(lastIndex.current, 0), ids.length - 1)] : null;
    setCurrent(next);
    const a = document.activeElement;
    if (next && (!a || a === document.body || !a.isConnected)) focusCard(domId(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, current]);
}
