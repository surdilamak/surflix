/**
 * og:url for link previews (PROD-QA F2). Server only.
 *
 * The middleware puts the path the browser asked for (before any rewrite) in PUBLIC_PATH_HEADER on every
 * apex page request and overwrites whatever the client sent. Layouts that declare `openGraph` call
 * ogUrl() so each page previews with its own URL instead of inheriting Home's. The value is a path;
 * metadataBase (the apex) makes it absolute. The query is dropped on purpose: a preview
 * names the page, not one filter state of it.
 */
import { headers } from 'next/headers';
import { hubPublicPath } from './portal-urls';
import { refPublicPath } from './site-paths';

export const PUBLIC_PATH_HEADER = 'x-surflix-public-path';

/** Internal or old paths -> the public one (belt and braces: the middleware already sends public paths). */
export function publicPathOf(raw: string): string {
  const path = (raw.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/';
  if (path === '/landing') return '/';
  if (path === '/referensi' || path.startsWith('/referensi/')) return refPublicPath(path.slice('/referensi'.length) || '/');
  return hubPublicPath(path);
}

export async function ogUrl(): Promise<string | undefined> {
  const raw = (await headers()).get(PUBLIC_PATH_HEADER);
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return undefined;
  return publicPathOf(raw);
}
