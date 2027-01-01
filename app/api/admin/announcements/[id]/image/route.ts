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
  const type = req.headers.get('content-type') || '';
  if (!/^multipart\/form-data/i.test(type)) return err(400, 'invalid', 'Send multipart/form-data with a "file" field');
  // the cap holds while streaming, with or without Content-Length (chunked uploads are counted too: Raka m1)
  const cap = LIMITS.image + 64 * 1024;
  if (Number(req.headers.get('content-length') || 0) > cap) return err(413, 'tooBig', 'Image must be 2 MB or smaller');
  const body = await readCapped(req, cap);
  if (body === 'tooBig') return err(413, 'tooBig', 'Image must be 2 MB or smaller');
  let file: FormDataEntryValue | null;
  try {
    file = (await new Response(body, { headers: { 'content-type': type } }).formData()).get('file');
  } catch {
    return err(400, 'invalid', 'Send multipart/form-data with a "file" field');
  }
  if (!(file instanceof File)) return err(400, 'invalid', 'Missing "file" field');
  let name: string;
  try {
    name = await saveImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof ImageError) return err(e.code === 'tooBig' ? 413 : e.code === 'storage' ? 500 : 400, e.code, e.message);
    console.error('[announcements] image upload failed:', e instanceof Error ? e.message : e);
    return err(500, 'storage', "Couldn't save the picture on the server");
  }
  // swap the file in only if nobody else changed it meanwhile, so two uploads at once never leave an orphan (Raka m2)
  let prev: string | null = cur.imagePath;
  try {
    for (let tries = 0; ; tries++) {
      const n = await prisma.announcement.updateMany({
        where: { id, imagePath: prev },
        data: { imagePath: name, contentVersion: { increment: 1 } },
      });
      if (n.count === 1) break;
      const again = await prisma.announcement.findUnique({ where: { id }, select: { imagePath: true } });
      if (!again) {
        await removeImage(name);
        return err(404, 'notFound', 'Announcement not found');
      }
      if (tries >= 3) throw new Error('image swap kept racing');
      prev = again.imagePath;
    }
  } catch (e) {
    console.error('[announcements] image saved but the row update failed, removing the file:', e instanceof Error ? e.message : e);
    await removeImage(name);
    return err(500, 'storage', "Couldn't save the picture on the server");
  }
  await removeImage(prev);
  const row = await prisma.announcement.findUnique({ where: { id } });
  await logEvent('announcement.image', g.admin, id, { action: 'set' });
  return ok(toAdmin(row!));
}

/** Read the request body, giving up as soon as it passes `cap` bytes (nothing past the cap is buffered). */
async function readCapped(req: Request, cap: number): Promise<Uint8Array<ArrayBuffer> | 'tooBig'> {
  if (!req.body) return new Uint8Array(new ArrayBuffer(0));
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel().catch(() => {});
      return 'tooBig';
    }
    parts.push(value);
  }
  const out = new Uint8Array(new ArrayBuffer(size));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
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
