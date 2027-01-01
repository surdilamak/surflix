/**
 * POST   /api/admin/announcements/:id/image   multipart/form-data, field "file" (JPEG/PNG/WebP, max 2 MB). Replaces any old image.
 * DELETE /api/admin/announcements/:id/image
 * Stored as WebP (max 1600 px wide) under ANNOUNCEMENT_DIR; served by GET /api/announcements/image/:file.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ImageError, LIMITS, removeImage, saveImage, toAdmin } from '@/lib/announcements';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { err, guard, logEvent, ok } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  const rl = await checkRateLimit({ ipAddress: getClientIp(req.headers), endpoint: 'admin-announce-image', max: 30, windowMs: 3_600_000 });
  if (!rl.allowed) return err(429, 'rateLimited', 'Too many uploads, try again later');
  const len = Number(req.headers.get('content-length') || 0);
  if (len > LIMITS.image + 64 * 1024) return err(413, 'tooBig', 'Image must be 2 MB or smaller');
  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get('file');
  } catch {
    return err(400, 'invalid', 'Send multipart/form-data with a "file" field');
  }
  if (!(file instanceof File)) return err(400, 'invalid', 'Missing "file" field');
  let name: string;
  try {
    name = await saveImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof ImageError) return err(e.code === 'tooBig' ? 413 : 400, e.code, e.message);
    throw e;
  }
  const row = await prisma.announcement.update({ where: { id }, data: { imagePath: name, contentVersion: { increment: 1 } } });
  await removeImage(cur.imagePath);
  await logEvent('announcement.image', g.admin, id, { action: 'set' });
  return ok(toAdmin(row));
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const cur = await prisma.announcement.findUnique({ where: { id } });
  if (!cur) return err(404, 'notFound', 'Announcement not found');
  const row = await prisma.announcement.update({ where: { id }, data: { imagePath: null, ...(cur.imagePath ? { contentVersion: { increment: 1 } } : {}) } });
  await removeImage(cur.imagePath);
  await logEvent('announcement.image', g.admin, id, { action: 'removed' });
  return ok(toAdmin(row));
}
