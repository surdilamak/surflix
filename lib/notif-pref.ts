/**
 * Bell preferences shared across the Surflix subdomains (landing, Request Hub, Reference):
 *  - `surflix_notif_mute`  '1' | '0'   chime muted
 *  - `surflix_notif_seen`  ISO time    createdAt of the newest item already announced in this browser
 *  - `surflix_notif_claim` token       short-lived; the tab whose token survives announces a new item
 * Stored as cookies on the parent domain (e.g. .surflix.my.id), like `surflix_lang` (lib/lang-pref.ts),
 * so muting on one site, or an item announced on one site, carries to the others. On hosts without a
 * parent domain (localhost, an IP) the cookie is host-only and localStorage is kept as the fallback.
 */

export const NOTIF_SEEN = 'surflix_notif_seen';
export const NOTIF_MUTE = 'surflix_notif_mute';
export const NOTIF_CLAIM = 'surflix_notif_claim'; // short-lived token: which tab announces a new item

function rootDomain(host: string): string | undefined {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return undefined;
  const stripped = host.replace(/^(reference|request|streaming|www)\./, '');
  return stripped.includes('.') ? stripped : undefined;
}

export function readNotifPref(key: string): string | null {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${key}=([^;]+)`));
    if (m) return decodeURIComponent(m[1]);
    // fallback: local dev hosts, and the value an earlier version kept in localStorage
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeNotifPref(key: string, value: string, maxAge = 31536000): void {
  try {
    const root = rootDomain(window.location.hostname);
    const domain = root ? `; domain=.${root}` : '';
    const secure = window.location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${key}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; samesite=lax${domain}${secure}`;
    if (root) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}
