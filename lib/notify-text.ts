/**
 * Client text for an inbox item, in the language picked in the UI (the server's `heading` / `body`
 * follow Guest.lang, which can lag behind the EN/ID pill). Unknown types fall back to the server text.
 * Keys: pb.notif.t.<type> (heading), pb.notif.b.<type> (body), pb.notif.n.<type> (body with a note).
 */
export const NOTIFICATION_TYPES = [
  'request_approved',
  'request_rejected',
  'request_processing',
  'request_partial',
  'request_available',
  'request_failed',
  'follow_available',
  'follow_cancelled',
] as const;

export interface InboxItem {
  id: string;
  type: string;
  title: string;
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  posterPath: string | null;
  note: string | null;
  url: string;
  heading: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

type T = (key: string, vars?: Record<string, string | number>) => string;

export function inboxText(item: InboxItem, t: T): { heading: string; body: string } {
  if (!(NOTIFICATION_TYPES as readonly string[]).includes(item.type)) return { heading: item.heading, body: item.body };
  const heading = t(`pb.notif.t.${item.type}`, { title: item.title });
  const body =
    item.note && item.type === 'request_rejected'
      ? t(`pb.notif.n.${item.type}`, { note: item.note })
      : t(`pb.notif.b.${item.type}`);
  return { heading, body };
}

/** "5 min ago" / "5 menit yang lalu" via Intl, no dependency. */
export function relativeTime(iso: string, lang: 'en' | 'id', now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / (86400 * 7)), 'week');
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}
