/** POST /api/admin/announcements/:id/publish (idempotent): visible to visitors inside its start/end window. */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { publishProblem, toAdmin } from '@/lib/announcements';
import { err, guard, logEvent, ok } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  const problem = publishProblem(cur);
  if (problem) return err(400, 'notPublishable', problem);
  if (cur.endsAt && cur.endsAt <= new Date()) return err(400, 'notPublishable', 'The end date is already in the past');
  if (cur.status === 'published') return ok(toAdmin(cur));
  const row = await prisma.announcement.update({ where: { id }, data: { status: 'published' } });
  await logEvent('announcement.published', g.admin, id, { title: cur.titleEn });
  return ok(toAdmin(row));
}
