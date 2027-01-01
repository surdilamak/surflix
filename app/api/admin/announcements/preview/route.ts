/**
 * POST /api/admin/announcements/preview?lang=en|id
 * Preview of UNSAVED form state: same validation as create, nothing is stored. Returns the public shape.
 * `imageUrl` (optional, a URL returned by the image endpoint) lets the preview show an uploaded image.
 */
import { NextRequest } from 'next/server';
import { createSchema, imageUrl, isImageFile, langOf, toPublic } from '@/lib/announcements';
import { err, guard, ok, readJson, zodMessage } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const g = await guard(req, false);
  if ('res' in g) return g.res;
  const body = await readJson(req);
  if (body === undefined || typeof body !== 'object' || body === null) return err(400, 'invalid', 'Send a JSON body');
  const { imageUrl: img, ...rest } = body as Record<string, unknown>;
  const parsed = createSchema.safeParse(rest);
  if (!parsed.success) return err(400, 'invalid', zodMessage(parsed.error));
  const file = typeof img === 'string' ? img.replace(imageUrl(''), '') : '';
  const now = new Date();
  const lang = langOf(req.nextUrl.searchParams.get('lang'));
  const item = toPublic(
    { id: 'preview', status: 'draft', createdBy: g.admin, createdAt: now, updatedAt: now, contentVersion: 1, imagePath: isImageFile(file) ? file : null, ...parsed.data },
    lang,
  );
  return ok({ lang, item });
}
