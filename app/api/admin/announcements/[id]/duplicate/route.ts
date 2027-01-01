/**
 * POST /api/admin/announcements/:id/duplicate
 * Copies an announcement as a new DRAFT: same content, audience and format; title gets " (copy)"; schedule cleared
 * (the old dates are usually past); the image file is copied, so deleting one never affects the other.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { copyImage, LIMITS, toAdmin } from '@/lib/announcements';
import { err, guard, logEvent, ok } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const { id } = await params;
  const src = await prisma.announcement.findUnique({ where: { id } });
  if (!src) return err(404, 'notFound', 'Announcement not found');
  const suffix = ' (copy)';
  const titleEn = src.titleEn.length + suffix.length > LIMITS.title ? src.titleEn.slice(0, LIMITS.title - suffix.length).trimEnd() + suffix : src.titleEn + suffix;
  const imagePath = await copyImage(src.imagePath);
  const row = await prisma.announcement.create({
    data: {
      format: src.format,
      status: 'draft',
      audience: src.audience,
      titleEn,
      titleId: src.titleId,
      bodyEn: src.bodyEn,
      bodyId: src.bodyId,
      ctaLabelEn: src.ctaLabelEn,
      ctaLabelId: src.ctaLabelId,
      ctaUrl: src.ctaUrl,
      imagePath,
      imageAltEn: src.imageAltEn,
      imageAltId: src.imageAltId,
      startsAt: null,
      endsAt: null,
      createdBy: g.admin,
    },
  });
  await logEvent('announcement.created', g.admin, row.id, { duplicatedFrom: id });
  return ok(toAdmin(row), 201);
}
