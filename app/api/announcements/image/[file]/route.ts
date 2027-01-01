/** GET /api/announcements/image/:file  public; file names are random 128-bit hex + .webp, replaced (never edited) on change. */
import { NextResponse } from 'next/server';
import { readImage } from '@/lib/announcements';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const buf = await readImage((await params).file);
  if (!buf) return NextResponse.json({ error: 'Not found', code: 'notFound' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
