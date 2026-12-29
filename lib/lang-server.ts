/**
 * Language for server components (landing). The `surflix_lang` cookie is shared with Request Hub and Reference;
 * ?lang=id|en in the URL wins so links can be shared.
 *
 * First visit (no cookie): with ONE_DOMAIN on, Accept-Language decides (ID when the browser prefers Indonesian,
 * otherwise EN). The cookie is NOT set here: it is written only when the person picks a language. With the flag off
 * the default stays English, as before.
 */
import { cookies, headers } from 'next/headers';
import type { Lang } from './i18n';
import { oneDomain } from './nav-flag';

/** 'id' when Indonesian is the most preferred language of an Accept-Language header (q-values honoured), else 'en'. */
export function langFromAcceptLanguage(header: string | null | undefined): Lang {
  if (!header) return 'en';
  let best: { tag: string; q: number } | null = null;
  for (const part of header.split(',')) {
    const [tagRaw, ...params] = part.trim().split(';');
    const tag = tagRaw.trim().toLowerCase();
    if (!tag || tag === '*') continue;
    const qp = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const q = qp ? Number(qp.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    if (!best || q > best.q) best = { tag, q };
  }
  if (!best) return 'en';
  // `id`, `id-ID`; the legacy `in` code is also Indonesian
  return best.tag === 'id' || best.tag.startsWith('id-') || best.tag === 'in' ? 'id' : 'en';
}

/** Language when the visitor has not chosen one yet (no cookie). EN unless ONE_DOMAIN is on and the browser prefers ID. */
export async function defaultLang(): Promise<Lang> {
  if (!(await oneDomain())) return 'en';
  return langFromAcceptLanguage((await headers()).get('accept-language'));
}

export async function getServerLang(query?: string | string[]): Promise<Lang> {
  const q = Array.isArray(query) ? query[0] : query;
  if (q === 'en' || q === 'id') return q;
  const c = (await cookies()).get('surflix_lang')?.value;
  if (c === 'id' || c === 'en') return c;
  return defaultLang();
}
