/**
 * GET /api/library/title?type=movie|tv&id=<tmdbId>
 *
 * A single title from the library (used by the "no map yet" page and the Watch deep link).
 * 200 with the row, or 200 with `null` when the title is not in the library: that is an expected
 * answer, not an error, so it must not show up as a failed request in the console (PROD-QA F4).
 * Both callers (film-map-page, use-title-state) already read `null` as "no row".
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getLibraryTitle } from '@/lib/connections';

export const dynamic = 'force-dynamic';

const schema = z.object({ type: z.enum(['movie', 'tv']), id: z.coerce.number().int().positive() });

export async function GET(req: NextRequest) {
  const parsed = schema.safeParse({
    type: req.nextUrl.searchParams.get('type'),
    id: req.nextUrl.searchParams.get('id'),
  });
  if (!parsed.success) return NextResponse.json({ error: 'Invalid params' }, { status: 400 });
  const title = await getLibraryTitle(parsed.data.id, parsed.data.type);
  if (!title) return NextResponse.json(null);
  return NextResponse.json(title);
}
