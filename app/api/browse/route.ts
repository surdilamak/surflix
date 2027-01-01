/**
 * GET /api/browse?scope=on|missing|all&q=&type=&genre=&yearFrom=&yearTo=&sort=&page=&limit=
 *
 * `year=YYYY` (old links) is read as yearFrom = yearTo = YYYY. `sort=new` (old links, Home rails) is read
 * as `added` in `on` and `released` elsewhere, so nothing that sent it changes order.
 *
 * One list shape over the library (scope=on) and Jellyseerr (missing / all). Contract:
 * `.planning/api/API-CONTRACT.md`, section "IA stage 2". Public, like /api/search.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { browse, BrowseError, BrowseParams } from '@/lib/browse';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

function fail(code: string, error: string, status: number, headers?: Record<string, string>) {
  return NextResponse.json({ error, code }, { status, headers });
}

const num = (max?: number) => z.coerce.number().int().min(1).max(max ?? Number.MAX_SAFE_INTEGER);
const yr = z.string().regex(/^\d{4}$/).transform(Number);
const SORTS = ['released', 'added', 'trending', 'soon', 'new'] as const;

const schema = z.object({
  scope: z.enum(['on', 'missing', 'all']).default('on'),
  type: z.enum(['movie', 'tv']).optional(),
  genre: num().optional(),
  year: yr.optional(),
  yearFrom: yr.optional(),
  yearTo: yr.optional(),
  sort: z.enum(SORTS).optional(),
  page: num().default(1),
  limit: num(60).optional(),
});

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const raw: Record<string, string> = {};
  for (const key of ['scope', 'type', 'genre', 'year', 'yearFrom', 'yearTo', 'sort', 'page', 'limit']) {
    const v = sp.get(key);
    if (v !== null && v !== '') raw[key] = v;
  }

  // sort is checked on its own so the error code is `badSort`, not `badParam`
  const sortRaw = raw.sort;
  if (sortRaw !== undefined && !(SORTS as readonly string[]).includes(sortRaw)) {
    return fail('badSort', 'Unknown sort.', 400);
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) return fail('badParam', 'Invalid query parameters.', 400);
  const v = parsed.data;

  const q = sp.get('q')?.trim() || undefined;
  if (q !== undefined && q.length < 2) return fail('shortQuery', 'Query must be at least 2 characters.', 400);
  if (q !== undefined && q.length > 100) return fail('badParam', 'Query is too long.', 400);

  const asked = v.sort === 'new' ? (v.scope === 'on' ? 'added' : 'released') : v.sort;
  const sort = asked ?? (v.scope === 'on' ? 'released' : 'trending');
  if (v.scope === 'on' && sort === 'soon') return fail('badSort', 'Coming soon is not available for titles on Surflix.', 400);
  if (v.scope !== 'on' && sort === 'added') return fail('badSort', 'Recently added is only available for titles on Surflix.', 400);

  // the range wins over the old single `year`; a reversed range is read the right way round
  let yearFrom = v.yearFrom ?? (v.yearTo == null ? v.year : undefined);
  let yearTo = v.yearTo ?? (v.yearFrom == null ? v.year : undefined);
  if (yearFrom != null && yearTo != null && yearFrom > yearTo) [yearFrom, yearTo] = [yearTo, yearFrom];

  if (q) {
    const limit = await checkRateLimit({ ipAddress: getClientIp(req.headers), endpoint: 'search', max: 60 });
    if (!limit.allowed) {
      return fail('rateLimited', 'Too many searches, try again later.', 429, { 'X-RateLimit-Reset': limit.resetAt.toISOString() });
    }
  }

  const params: BrowseParams = { scope: v.scope, q, type: v.type, genre: v.genre, yearFrom, yearTo, sort, page: v.page, limit: v.limit };
  try {
    const result = await browse(params);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof BrowseError) return fail(err.code, err.message, err.status);
    console.error('[Browse API] Error:', (err as Error).message);
    return fail('db', 'Something went wrong.', 500);
  }
}
