/**
 * POST /api/admin/connections/generate
 *
 * Admin-only. Body: { tmdbId, mediaType }.
 * Runs the LLM -> TMDB -> Jellyfin library filter pipeline, saves as PENDING_REVIEW.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/session';
import { generateConnections } from '@/lib/connections';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const schema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
});

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }

  try {
    const summary = await generateConnections(body.tmdbId, body.mediaType);
    return NextResponse.json({ success: true, summary });
  } catch (err: any) {
    console.error('[POST /api/admin/connections/generate]', err.message);
    return NextResponse.json({ error: err.message || 'Generation failed' }, { status: 500 });
  }
}
