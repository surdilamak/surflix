/**
 * GET  /api/admin/announcements?status=draft|published&state=&cursor=<id>&limit=20   admin list, newest first
 * POST /api/admin/announcements                                                    create a DRAFT
 * See .planning/api/API-CONTRACT.md (Announcements).
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createSchema, toAdmin } from '@/lib/announcements';
import { err, guard, logEvent, ok, readJson, zodMessage } from '@/lib/announcements-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const g = await guard(req, false);
  if ('res' in g) return g.res;
  const q = req.nextUrl.searchParams;
  const status = q.get('status');
  const cursor = q.get('cursor') || undefined;
  const limit = Math.min(Math.max(Number(q.get('limit')) || 20, 1), 50);
  const rows = await prisma.announcement.findMany({
    where: status === 'draft' || status === 'published' ? { status } : {},
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, limit);
  const now = new Date();
  return ok({ items: page.map((r) => toAdmin(r, now)), nextCursor: rows.length > limit ? page[page.length - 1].id : null });
}

export async function POST(req: NextRequest) {
  const g = await guard(req, true);
  if ('res' in g) return g.res;
  const body = await readJson(req);
  if (body === undefined) return err(400, 'invalid', 'Send a JSON body');
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return err(400, 'invalid', zodMessage(parsed.error));
  const row = await prisma.announcement.create({ data: { ...parsed.data, status: 'draft', createdBy: g.admin } });
  await logEvent('announcement.created', g.admin, row.id, { format: row.format });
  return ok(toAdmin(row), 201);
}
