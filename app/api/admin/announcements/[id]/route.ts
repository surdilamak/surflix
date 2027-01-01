/**
 * GET    /api/admin/announcements/:id
 * PATCH  /api/admin/announcements/:id   partial update (draft or published; dismissals reset only when visible content changes)
 * DELETE /api/admin/announcements/:id   also deletes the image file
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { publishProblem, removeImage, toAdmin, updateSchema, visibleChanged } from '@/lib/announcements';
import { err, guard, logEvent, ok, readJson, zodMessage } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, false);
  if ('res' in g) return g.res;
  const row = await prisma.announcement.findUnique({ where: { id: (await params).id } });
  return row ? ok(toAdmin(row)) : err(404, 'notFound', 'Announcement not found');
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  const body = await readJson(req);
  if (body === undefined) return err(400, 'invalid', 'Send a JSON body');
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return err(400, 'invalid', zodMessage(parsed.error));
  const next = { ...cur, ...parsed.data };
  // cross-field rules against the merged row
  if (next.ctaUrl && !next.ctaLabelEn) return err(400, 'invalid', 'ctaLabelEn: A link needs an English button label');
  if (next.startsAt && next.endsAt && next.endsAt <= next.startsAt) return err(400, 'invalid', 'endsAt: End must be after start');
  if (cur.status === 'published') {
    const p = publishProblem(next);
    if (p) return err(400, 'invalid', p); // a live announcement must stay publishable; unpublish first to blank it
  }
  const row = await prisma.announcement.update({ where: { id }, data: { ...parsed.data, ...(visibleChanged(cur, parsed.data) ? { contentVersion: { increment: 1 } } : {}) } });
  await logEvent('announcement.updated', g.admin, id, { fields: Object.keys(parsed.data) });
  return ok(toAdmin(row));
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  await prisma.announcement.delete({ where: { id } });
  await removeImage(cur.imagePath);
  await logEvent('announcement.deleted', g.admin, id, { title: cur.titleEn });
  return ok({ success: true });
}
