/**
 * Announcements: validation, image storage and the public shape.
 *
 * Text is plain text only (no HTML anywhere; clients render it as text). The CTA link is a relative path or https.
 * Images are re-encoded to WebP with sharp (strips metadata, proves it is a real image) and stored on the /data volume.
 */
import { z } from 'zod';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { Announcement } from '@prisma/client';

export const FORMATS = ['banner', 'modal'] as const;
export const AUDIENCES = ['everyone', 'signed_in', 'signed_out'] as const;
export const STATUSES = ['draft', 'published'] as const;
export type Format = (typeof FORMATS)[number];

export const LIMITS = { title: 80, body: 400, cta: 30, url: 500, alt: 120, image: 2 * 1024 * 1024, imageMaxWidth: 1600 };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
// a tag starts right after "<" ("<b", "</p", "<!--"); "< 5 min" and "a < b" are plain text (Raka m3)
const HTMLISH = /<\/?[a-z!?]/i;

/** Plain text: control and bidi-override characters removed, CRLF -> LF, trimmed; HTML-looking input is refused. */
function text(max: number, multiline = false) {
  return z
    .string()
    .transform((s) => s.replace(/\r\n?/g, '\n').replace(CONTROL, '').replace(multiline ? /[ \t]+\n/g : /\s+/g, multiline ? '\n' : ' ').trim())
    .pipe(z.string().max(max, `At most ${max} characters`))
    .refine((s) => !HTMLISH.test(s), 'HTML is not allowed');
}

/** "" | "/path" (not "//host", no backslash) | "https://host/...". Anything else (http:, javascript:, data:, mailto:) is refused. */
export function cleanCtaUrl(raw: string): string | null {
  const s = raw.trim();
  if (s === '') return '';
  if (s.length > LIMITS.url || /[\s\\\u0000-\u001F]/.test(s)) return null;
  if (s.startsWith('/')) return s.startsWith('//') ? null : s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

const date = z
  .union([z.string().datetime({ offset: true }), z.null()])
  .transform((v) => (v ? new Date(v) : null));

const fields = {
  format: z.enum(FORMATS),
  audience: z.enum(AUDIENCES),
  titleEn: text(LIMITS.title).pipe(z.string().min(1, 'English title is required')),
  titleId: text(LIMITS.title),
  bodyEn: text(LIMITS.body, true),
  bodyId: text(LIMITS.body, true),
  ctaLabelEn: text(LIMITS.cta),
  ctaLabelId: text(LIMITS.cta),
  ctaUrl: z.string().transform((s, ctx) => {
    const c = cleanCtaUrl(s);
    if (c === null) ctx.addIssue({ code: 'custom', message: 'Link must be a /path or an https:// URL' });
    return c ?? '';
  }),
  imageAltEn: text(LIMITS.alt),
  imageAltId: text(LIMITS.alt),
  startsAt: date,
  endsAt: date,
};

function crossChecks(v: Partial<Record<keyof typeof fields, unknown>>, ctx: z.RefinementCtx) {
  const s = v.startsAt as Date | null | undefined;
  const e = v.endsAt as Date | null | undefined;
  if (s && e && e <= s) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End must be after start' });
  if (v.ctaUrl && !(v.ctaLabelEn as string)) ctx.addIssue({ code: 'custom', path: ['ctaLabelEn'], message: 'A link needs an English button label' });
}

/** Create: everything except the title has a default, so a draft can be saved half-written. */
export const createSchema = z
  .object({
    ...fields,
    format: fields.format.default('banner'),
    audience: fields.audience.default('everyone'),
    titleId: fields.titleId.default(''),
    bodyEn: fields.bodyEn.default(''),
    bodyId: fields.bodyId.default(''),
    ctaLabelEn: fields.ctaLabelEn.default(''),
    ctaLabelId: fields.ctaLabelId.default(''),
    ctaUrl: fields.ctaUrl.default(''),
    imageAltEn: fields.imageAltEn.default(''),
    imageAltId: fields.imageAltId.default(''),
    startsAt: date.default(null),
    endsAt: date.default(null),
  })
  .strict()
  .superRefine(crossChecks);

export const updateSchema = z.object(fields).partial().strict();

/** What publishing needs on top of the draft rules. Returns a message or null. */
export function publishProblem(a: Pick<Announcement, 'format' | 'titleEn' | 'bodyEn' | 'ctaUrl' | 'ctaLabelEn' | 'startsAt' | 'endsAt'>): string | null {
  if (!a.titleEn) return 'English title is required';
  if (a.format === 'modal' && !a.bodyEn) return 'A modal needs an English message';
  if (a.ctaUrl && !a.ctaLabelEn) return 'A link needs an English button label';
  if (a.startsAt && a.endsAt && a.endsAt <= a.startsAt) return 'End must be after start';
  return null;
}

// ---------- public shape ----------

export type Lang = 'en' | 'id';

export interface PublicAnnouncement {
  id: string;
  /** dismissal key `<id>.<contentVersion>`: changes only when visible content changes (not schedule, audience or status) */
  key: string;
  format: Format;
  title: string;
  body: string;
  cta: { label: string; url: string; external: boolean } | null;
  image: { url: string; alt: string } | null;
  startsAt: string | null;
  endsAt: string | null;
}

/** Fields a visitor can see. A change in any of these (or the image) bumps `contentVersion`, so dismissals reset. */
const VISIBLE = ['format', 'titleEn', 'titleId', 'bodyEn', 'bodyId', 'ctaLabelEn', 'ctaLabelId', 'ctaUrl', 'imageAltEn', 'imageAltId', 'imagePath'] as const;

export function visibleChanged(cur: Announcement, next: Partial<Announcement>): boolean {
  return VISIBLE.some((k) => k in next && next[k] !== cur[k]);
}

export const announcementKey = (a: Pick<Announcement, 'id' | 'contentVersion'>) => `${a.id}.${a.contentVersion}`;

export function toPublic(a: Announcement, lang: Lang): PublicAnnouncement {
  const pick = (en: string, id: string) => (lang === 'id' && id ? id : en);
  const label = pick(a.ctaLabelEn, a.ctaLabelId);
  return {
    id: a.id,
    key: announcementKey(a),
    format: a.format === 'modal' ? 'modal' : 'banner',
    title: pick(a.titleEn, a.titleId),
    body: pick(a.bodyEn, a.bodyId),
    cta: a.ctaUrl && label ? { label, url: a.ctaUrl, external: !a.ctaUrl.startsWith('/') } : null,
    image: a.format === 'modal' && a.imagePath ? { url: imageUrl(a.imagePath), alt: pick(a.imageAltEn, a.imageAltId) } : null,
    startsAt: a.startsAt?.toISOString() ?? null,
    endsAt: a.endsAt?.toISOString() ?? null,
  };
}

/** Admin view: every field, plus the computed state. */
export function toAdmin(a: Announcement, now = new Date()) {
  return {
    id: a.id,
    format: a.format,
    status: a.status,
    audience: a.audience,
    titleEn: a.titleEn,
    titleId: a.titleId,
    bodyEn: a.bodyEn,
    bodyId: a.bodyId,
    ctaLabelEn: a.ctaLabelEn,
    ctaLabelId: a.ctaLabelId,
    ctaUrl: a.ctaUrl,
    imageUrl: a.imagePath ? imageUrl(a.imagePath) : null,
    imageAltEn: a.imageAltEn,
    imageAltId: a.imageAltId,
    startsAt: a.startsAt?.toISOString() ?? null,
    endsAt: a.endsAt?.toISOString() ?? null,
    contentVersion: a.contentVersion,
    createdBy: a.createdBy,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    state: stateOf(a, now),
  };
}

/** draft | scheduled (published, not started) | live | ended */
export function stateOf(a: Pick<Announcement, 'status' | 'startsAt' | 'endsAt'>, now: Date): 'draft' | 'scheduled' | 'live' | 'ended' {
  if (a.status !== 'published') return 'draft';
  if (a.startsAt && a.startsAt > now) return 'scheduled';
  if (a.endsAt && a.endsAt <= now) return 'ended';
  return 'live';
}

export const imageUrl = (file: string) => `/api/announcements/image/${file}`;

// ---------- image storage ----------

const FILE_RE = /^[a-f0-9]{32}\.webp$/;
export const isImageFile = (f: string) => FILE_RE.test(f);

/** ANNOUNCEMENT_DIR, else "announcements" next to the SQLite file (prod: /data/announcements). */
export function imageDir(): string {
  if (process.env.ANNOUNCEMENT_DIR) return path.resolve(process.env.ANNOUNCEMENT_DIR);
  const url = process.env.DATABASE_URL || '';
  if (url.startsWith('file:')) {
    const p = url.slice(5).split('?')[0];
    return path.join(path.dirname(path.isAbsolute(p) ? p : path.resolve(process.cwd(), 'prisma', p)), 'announcements');
  }
  return path.resolve(process.cwd(), 'data', 'announcements');
}

export class ImageError extends Error {
  constructor(public code: 'tooBig' | 'badImage' | 'storage', message: string) {
    super(message);
  }
}

/** Validate (real image, jpeg/png/webp), resize, re-encode to WebP and write it. Returns the file name. */
export async function saveImage(input: Buffer): Promise<string> {
  if (input.length > LIMITS.image) throw new ImageError('tooBig', 'Image must be 2 MB or smaller');
  const sharp = (await import('sharp')).default;
  let out: Buffer;
  try {
    const img = sharp(input, { limitInputPixels: 40_000_000, animated: false });
    const meta = await img.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) throw new Error('format');
    if (!meta.width || !meta.height || meta.width < 200 || meta.height < 100) throw new Error('small');
    out = await img
      .rotate()
      .resize({ width: LIMITS.imageMaxWidth, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new ImageError('badImage', 'Use a JPEG, PNG or WebP image, at least 200x100');
  }
  const dir = imageDir();
  const name = `${randomBytes(16).toString('hex')}.webp`;
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), out, { mode: 0o644 });
  } catch (e) {
    // e.g. /data mapped root-owned on the host: say so in the log, give the admin a plain message (Raka m2)
    const code = (e as NodeJS.ErrnoException)?.code ?? 'unknown';
    console.error(`[announcements] could not write image to ${dir} (${code}). Check that the folder is writable by the app user.`);
    await fs.rm(path.join(dir, name), { force: true }).catch(() => {});
    throw new ImageError('storage', "Couldn't save the picture on the server");
  }
  return name;
}

/** Copy an image file under a new random name. Returns the new name, or null when the source is missing. */
export async function copyImage(file: string | null | undefined): Promise<string | null> {
  if (!file || !isImageFile(file)) return null;
  const name = `${randomBytes(16).toString('hex')}.webp`;
  try {
    await fs.copyFile(path.join(imageDir(), file), path.join(imageDir(), name));
    return name;
  } catch {
    return null;
  }
}

export async function readImage(file: string): Promise<Buffer | null> {
  if (!isImageFile(file)) return null;
  try {
    return await fs.readFile(path.join(imageDir(), file));
  } catch {
    return null;
  }
}

export async function removeImage(file: string | null | undefined): Promise<void> {
  if (!file || !isImageFile(file)) return;
  await fs.rm(path.join(imageDir(), file), { force: true }).catch(() => {});
}

// ---------- request guards ----------

/** CSRF guard for cookie-authenticated writes: a present Origin must be the host the request was sent to. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // non-browser clients; the SameSite=Lax admin cookie already blocks cross-site writes
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function langOf(v: string | null | undefined, fallback: Lang = 'en'): Lang {
  return v === 'id' || v === 'en' ? v : fallback;
}
