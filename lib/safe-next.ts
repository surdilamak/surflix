/**
 * A "return to" target after sign-in. Same origin only: a path that starts with a single `/`.
 * Rejected (null): other hosts, protocol-relative `//x`, backslashes, control characters, `/\`, absolute URLs.
 * Pure, so the check script can run it.
 */
export function safeNext(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 500) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  // percent-encoded slashes/backslashes at the start could become `//` or `/\` after a decode
  if (/^\/(%2f|%5c)/i.test(raw)) return null;
  try {
    const u = new URL(raw, 'https://surflix.invalid');
    if (u.origin !== 'https://surflix.invalid') return null;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}
