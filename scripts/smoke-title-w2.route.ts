// TEST HARNESS ONLY (T5). Copied by hand into a scratch clone as app/api/t5h/route.ts; never ships.
import { NextRequest, NextResponse } from 'next/server';
import { getTitlePage, mapSeasons } from '@/lib/title-page';
import { normLang } from '@/lib/title-facts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get('seasons')) return NextResponse.json(mapSeasons(JSON.parse(q.get('seasons')!)));
  const t0 = Date.now();
  const data = await getTitlePage(q.get('type') === 'tv' ? 'tv' : 'movie', Number(q.get('id')), normLang(q.get('lang')), { retry: q.get('retry') === '1' });
  return NextResponse.json({ ms: Date.now() - t0, data });
}
