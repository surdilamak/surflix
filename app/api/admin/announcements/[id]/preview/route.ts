/**
 * GET /api/admin/announcements/:id/preview?lang=en|id
 * The exact public shape (same as /api/announcements/active items) of a saved announcement, whatever its status or window.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { langOf, toPublic } from '@/lib/announcements';
import { err, guard, ok } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req, false);
  if ('res' in g) return g.res;
  const row = await prisma.announcement.findUnique({ where: { id: (await params).id } });
  if (!row) return err(404, 'notFound', 'Announcement not found');
  const lang = langOf(req.nextUrl.searchParams.get('lang'));
  return ok({ lang, item: toPublic(row, lang) });
}
