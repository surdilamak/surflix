/**
 * Dismissed announcement keys live in the cookie `surflix_ann_dismissed` (parent domain like `surflix_lang`,
 * 180 days, last 10 keys, keys joined with "~"). Not httpOnly: the client writes it on dismiss, the server reads it
 * so the layout can leave dismissed banners out of the HTML. Pure helpers here are safe on server and client.
 */
export const DISMISS_COOKIE = 'surflix_ann_dismissed';
export const DISMISS_MAX = 10;
const KEY_RE = /^[A-Za-z0-9]{10,40}\.\d{1,6}$/;

export function parseDismissed(value: string | null | undefined): string[] {
  if (!value) return [];
  return value.split('~').filter((k) => KEY_RE.test(k)).slice(-DISMISS_MAX);
}

/** Add a key (moved to the end), keep the newest DISMISS_MAX. */
export function addDismissed(current: string[], key: string): string[] {
  if (!KEY_RE.test(key)) return current;
  return [...current.filter((k) => k !== key), key].slice(-DISMISS_MAX);
}

export const serializeDismissed = (keys: string[]) => keys.join('~');

function rootDomain(host: string): string | undefined {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return undefined;
  const stripped = host.replace(/^(reference|request|www)\./, '');
  return stripped.includes('.') ? stripped : undefined;
}

/** Client only. Remembers a dismissal (banner ✕, any way of closing the modal). */
export function dismissAnnouncement(key: string): void {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${DISMISS_COOKIE}=([^;]+)`));
    const next = serializeDismissed(addDismissed(parseDismissed(m ? decodeURIComponent(m[1]) : ''), key));
    const root = rootDomain(window.location.hostname);
    const domain = root ? `; domain=.${root}` : '';
    const secure = window.location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${DISMISS_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=${180 * 86400}; samesite=lax${domain}${secure}`;
  } catch {}
}

/** Client only. Current dismissed keys. */
export function readDismissed(): string[] {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${DISMISS_COOKIE}=([^;]+)`));
    return parseDismissed(m ? decodeURIComponent(m[1]) : '');
  } catch {
    return [];
  }
}
