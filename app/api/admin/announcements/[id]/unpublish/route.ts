/** POST /api/admin/announcements/:id/unpublish (idempotent): back to draft, hidden immediately. */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { toAdmin } from '@/lib/announcements';
import { err, guard, logEvent, ok } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  if (cur.status === 'draft') return ok(toAdmin(cur));
  const row = await prisma.announcement.update({ where: { id }, data: { status: 'draft' } });
  await logEvent('announcement.unpublished', g.admin, id, { title: cur.titleEn });
  return ok(toAdmin(row));
}
