/**
 * Classes for a 48px title page button or link (Primary orange, Secondary lifted, Text). A plain module, so
 * server components (the 404, the sections) can call it; status-tile.tsx re-exports it for client code.
 * Styles: status-tile.css.
 */
import { cn } from '@/lib/utils';

export type TitleButtonKind = 'primary' | 'secondary' | 'text';

/** classes for a button or link in the action row: `<a className={tpBtn('primary')}>` */
export function tpBtn(kind: TitleButtonKind, className?: string): string {
  return cn('tp-btn', `tp-btn--${kind}`, className);
}
