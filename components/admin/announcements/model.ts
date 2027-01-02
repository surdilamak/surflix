/**
 * Announcements admin: the form model, client-side checks and the server error mapping, in Nadia's words
 * (.geeky/content/ADMIN-ANNOUNCEMENTS-COPY.md §3-6). Times are WIB (lib/admin-format.ts).
 */
import { fromWibInput, span, toWibInput, wibLong, wibShort } from '@/lib/admin-format';

// bannerPhone: title + message that fit the phone banner's 4 lines at 390px, measured 2027-01-02 (EN 134, ID 130,
// a one-word title 139; the lowest is used). The editor still trusts the measured clamp of the preview first.
export const LIMITS = { title: 80, body: 400, cta: 30, url: 500, alt: 120, bannerSoft: 110, bannerPhone: 130 } as const;

export type Format = 'banner' | 'modal';
export type Audience = 'everyone' | 'signed_in' | 'signed_out';
export type State = 'draft' | 'scheduled' | 'live' | 'ended';

/** The admin shape from the API (contract "A"). */
export interface Ann {
  id: string;
  format: Format;
  status: 'draft' | 'published';
  audience: Audience;
  titleEn: string;
  titleId: string;
  bodyEn: string;
  bodyId: string;
  ctaLabelEn: string;
  ctaLabelId: string;
  ctaUrl: string;
  imageUrl: string | null;
  imageAltEn: string;
  imageAltId: string;
  startsAt: string | null;
  endsAt: string | null;
  contentVersion: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  state: State;
}

/** The form: every text as typed, the two dates as datetime-local values read in WIB ("" = open). */
export interface Form {
  format: Format;
  audience: Audience;
  titleEn: string;
  titleId: string;
  bodyEn: string;
  bodyId: string;
  ctaLabelEn: string;
  ctaLabelId: string;
  ctaUrl: string;
  imageAltEn: string;
  imageAltId: string;
  startsAt: string;
  endsAt: string;
}

export type FieldKey = keyof Form | 'image';

export const EMPTY: Form = {
  format: 'banner',
  audience: 'everyone',
  titleEn: '',
  titleId: '',
  bodyEn: '',
  bodyId: '',
  ctaLabelEn: '',
  ctaLabelId: '',
  ctaUrl: '',
  imageAltEn: '',
  imageAltId: '',
  startsAt: '',
  endsAt: '',
};

export function formOf(a: Ann): Form {
  return {
    format: a.format,
    audience: a.audience,
    titleEn: a.titleEn,
    titleId: a.titleId,
    bodyEn: a.bodyEn,
    bodyId: a.bodyId,
    ctaLabelEn: a.ctaLabelEn,
    ctaLabelId: a.ctaLabelId,
    ctaUrl: a.ctaUrl,
    imageAltEn: a.imageAltEn,
    imageAltId: a.imageAltId,
    startsAt: toWibInput(a.startsAt),
    endsAt: toWibInput(a.endsAt),
  };
}

/** The API body (create / PATCH / preview): dates as ISO with +07:00, or null. */
export function bodyOf(f: Form) {
  return {
    format: f.format,
    audience: f.audience,
    titleEn: f.titleEn,
    titleId: f.titleId,
    bodyEn: f.bodyEn,
    bodyId: f.bodyId,
    ctaLabelEn: f.ctaLabelEn,
    ctaLabelId: f.ctaLabelId,
    ctaUrl: f.ctaUrl.trim(),
    imageAltEn: f.imageAltEn,
    imageAltId: f.imageAltId,
    startsAt: f.startsAt ? fromWibInput(f.startsAt) : null,
    endsAt: f.endsAt ? fromWibInput(f.endsAt) : null,
  };
}

const VISIBLE: Array<keyof Form> = ['format', 'titleEn', 'titleId', 'bodyEn', 'bodyId', 'ctaLabelEn', 'ctaLabelId', 'ctaUrl', 'imageAltEn', 'imageAltId'];
export const visibleDirty = (a: Form, b: Form) => VISIBLE.some((k) => a[k] !== b[k]);
export const dirtyOf = (a: Form, b: Form) => (Object.keys(a) as Array<keyof Form>).some((k) => a[k] !== b[k]);

export const FORMAT_WORD: Record<Format, string> = { banner: 'Banner', modal: 'Pop-up' };
export const AUDIENCE_WORD: Record<Audience, string> = { everyone: 'Everyone', signed_in: 'Signed in', signed_out: 'Signed out' };
export const AUDIENCE_PHRASE: Record<Audience, string> = {
  everyone: 'everyone',
  signed_in: 'people who are signed in',
  signed_out: 'people who are signed out',
};
export const STATE_WORD: Record<State, string> = { draft: 'Draft', scheduled: 'Scheduled', live: 'Live', ended: 'Ended' };
export const STATE_TONE = { draft: 'neutral', scheduled: 'blue', live: 'green', ended: 'done' } as const;

// a tag starts right after "<" ("<b", "</p", "<!--"); "< 5 min" and "a < b" are plain text (Raka m3)
const HTMLISH = /<\/?[a-z!?]/i;
const startMs = (f: Form) => (f.startsAt ? Date.parse(fromWibInput(f.startsAt) ?? '') : NaN);
const endMs = (f: Form) => (f.endsAt ? Date.parse(fromWibInput(f.endsAt) ?? '') : NaN);

/** Does the start lie in the future (the orange label reads Schedule instead of Publish)? */
export const startsLater = (f: Form, now = Date.now()) => Number.isFinite(startMs(f)) && startMs(f) > now;

function urlProblem(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.length > LIMITS.url) return 'The address is too long. Keep it to 500 characters.';
  if (/[\s\\]/.test(s)) return "The address can't contain spaces or backslashes.";
  if (/^http:/i.test(s)) return 'Use https://, not http://.';
  if (s.startsWith('/') && !s.startsWith('//')) return null;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password) return null;
  } catch {}
  return 'Use a path starting with / or an https:// address.';
}

function textProblem(v: string, max: number, what: string): string | null {
  if (v.length > max) return `The ${what} is ${v.length} characters. ${what === 'title' ? 'Shorten it to' : what === 'message' ? 'Shorten it to' : 'Keep it to'} ${max} or fewer.`;
  if (HTMLISH.test(v)) return 'Use plain text only. Remove tags like <b> or </p>.';
  return null;
}

/**
 * Field problems. `publishing`: the stricter rules of Publish / Schedule (title, a pop-up's message, an end in the
 * past). Keys are form fields; the order is the form's order (the first one is where Publish scrolls to).
 */
export function problems(f: Form, opts: { publishing: boolean; live?: boolean; now?: number }): Partial<Record<FieldKey, string>> {
  const out: Partial<Record<FieldKey, string>> = {};
  const now = opts.now ?? Date.now();
  const strict = opts.publishing || opts.live;
  const t = textProblem(f.titleEn, LIMITS.title, 'title');
  if (t) out.titleEn = t;
  else if (!f.titleEn.trim()) {
    if (opts.live) out.titleEn = "It's live, so the title can't be empty. Unpublish it first to clear it.";
    else if (strict) out.titleEn = 'Add a title.';
  }
  const b = textProblem(f.bodyEn, LIMITS.body, 'message');
  if (b) out.bodyEn = b;
  else if (strict && f.format === 'modal' && !f.bodyEn.trim())
    out.bodyEn = opts.live ? "It's live, so the message can't be empty. Unpublish it first to clear it." : 'A pop-up needs a message. Add one, or switch to Banner.';
  const ti = textProblem(f.titleId, LIMITS.title, 'title');
  if (ti) out.titleId = ti;
  const bi = textProblem(f.bodyId, LIMITS.body, 'message');
  if (bi) out.bodyId = bi;
  const u = urlProblem(f.ctaUrl);
  if (u) out.ctaUrl = u;
  const le = textProblem(f.ctaLabelEn, LIMITS.cta, 'button text');
  if (le) out.ctaLabelEn = le;
  else if (f.ctaUrl.trim() && !f.ctaLabelEn.trim()) out.ctaLabelEn = 'Add button text, or remove the address.';
  const li = textProblem(f.ctaLabelId, LIMITS.cta, 'button text');
  if (li) out.ctaLabelId = li;
  const ae = textProblem(f.imageAltEn, LIMITS.alt, 'description');
  if (ae) out.imageAltEn = ae;
  const ai = textProblem(f.imageAltId, LIMITS.alt, 'description');
  if (ai) out.imageAltId = ai;
  const s = startMs(f);
  const e = endMs(f);
  if (Number.isFinite(s) && Number.isFinite(e) && e <= s) out.endsAt = 'The end is before the start. Pick a later end.';
  else if (opts.publishing && Number.isFinite(e) && e <= now) out.endsAt = 'That end time has passed. Pick a time in the future, or clear it.';
  return out;
}

const PATHS: Array<keyof Form> = ['titleEn', 'titleId', 'bodyEn', 'bodyId', 'ctaLabelEn', 'ctaLabelId', 'ctaUrl', 'imageAltEn', 'imageAltId', 'startsAt', 'endsAt'];

/**
 * A server error ({ error, code }) onto the form: `field: message; ...` segments land on their field, in the plain
 * words of §6 (computed from the form, so the wording is the same as the live checks). Anything else is one line.
 */
export function mapServerError(status: number, data: { error?: string; code?: string }, f: Form): { fields: Partial<Record<FieldKey, string>>; line: string | null } {
  if (status === 0) return { fields: {}, line: "Couldn't save. Check your connection and try again." };
  if (status === 401) return { fields: {}, line: 'Your session has ended. Sign in again.' };
  if (status === 403) return { fields: {}, line: "This account can't change announcements." };
  if (status === 429) return { fields: {}, line: 'Too many changes in a short time. Wait a few minutes and try again.' };
  if (status === 404) return { fields: {}, line: 'This announcement no longer exists. It may have been deleted.' };
  const msg = data.error ?? '';
  if (status === 400 && (data.code === 'invalid' || data.code === 'notPublishable')) {
    const local = problems(f, { publishing: true });
    const fields: Partial<Record<FieldKey, string>> = {};
    for (const seg of msg.split(';').map((x) => x.trim()).filter(Boolean)) {
      const m = seg.match(/^([a-zA-Z]+):\s*(.*)$/);
      const key = (m && PATHS.includes(m[1] as keyof Form) ? m[1] : null) as keyof Form | null;
      const text = m ? m[2] : seg;
      if (key) fields[key] = local[key] ?? plain(text, key, f);
      else if (/English title/i.test(text)) fields.titleEn = local.titleEn ?? 'Add a title.';
      else if (/modal needs/i.test(text)) fields.bodyEn = local.bodyEn ?? 'A pop-up needs a message. Add one, or switch to Banner.';
      else if (/button label/i.test(text)) fields.ctaLabelEn = 'Add button text, or remove the address.';
      else if (/after start/i.test(text)) fields.endsAt = 'The end is before the start. Pick a later end.';
      else if (/in the past/i.test(text)) fields.endsAt = 'That end time has passed. Pick a time in the future, or clear it.';
    }
    if (Object.keys(fields).length) return { fields, line: null };
  }
  return { fields: {}, line: "Couldn't save. Check your connection and try again." };
}

function plain(text: string, key: keyof Form, f: Form): string {
  if (/HTML/i.test(text)) return 'Use plain text only. Remove tags like <b> or </p>.';
  if (key === 'ctaUrl') return urlProblem(f.ctaUrl) ?? 'Use a path starting with / or an https:// address.';
  if (key === 'endsAt') return 'The end is before the start. Pick a later end.';
  return text;
}

/** The image endpoint's refusals, in the drop zone's words (§6). */
export function imageError(status: number, data: { code?: string; error?: string }, file?: File): string {
  if (status === 413 || data.code === 'tooBig') return 'That file is over 2 MB. Choose a smaller one.';
  if (status === 429) return 'Too many uploads this hour. Try again in a while.';
  if (data.code === 'storage') return "The server couldn't store the picture. Try again; if it keeps failing, the data folder may not be writable.";
  if (data.code === 'badImage') {
    if (file && /svg|gif/i.test(file.type)) return "SVG and GIF aren't supported. Use a JPG, PNG or WebP.";
    if (/200/.test(data.error ?? '') && file && /jpe?g|png|webp/i.test(file.type)) return 'That picture is too small. Use one at least 200 × 100.';
    return "That file isn't a JPG, PNG or WebP picture.";
  }
  return "Couldn't upload the picture. Try again.";
}

/** "Shows from Fri 3 Jan, 09:00 until Sun 5 Jan, 23:59 WIB (2 days 15 h)." and its three siblings (§3.8). */
export function summary(f: Form): string {
  const s = startMs(f);
  const e = endMs(f);
  const hasS = Number.isFinite(s);
  const hasE = Number.isFinite(e);
  if (hasS && hasE) return `Shows from ${wibLong(new Date(s))} until ${wibLong(new Date(e))} WIB (${span(e - s)}).`;
  if (hasS) return `Shows from ${wibLong(new Date(s))} WIB and stays until you unpublish it.`;
  if (hasE) return `Shows as soon as you publish, until ${wibLong(new Date(e))} WIB (${span(e - Date.now())}).`;
  return 'Shows as soon as you publish and stays until you unpublish it.';
}

/** The table's "Shows (WIB)" cell: "3 Jan, 09:00 → 5 Jan, 23:59" / "Now → no end". */
export function showsCell(a: Pick<Ann, 'startsAt' | 'endsAt'>, withTime = true): string {
  return `${a.startsAt ? wibShort(a.startsAt, withTime) : 'Now'} → ${a.endsAt ? wibShort(a.endsAt, withTime) : 'no end'}`;
}

/** Publish / schedule confirmation (§4): title, body. */
export function publishConfirm(f: Form): { title: string; body: string; label: 'Publish' | 'Schedule' } {
  const what = f.format === 'modal' ? 'pop-up' : 'banner';
  const later = startsLater(f);
  const e = endMs(f);
  const s = startMs(f);
  const noId = !f.titleId.trim() ? ' Visitors who read in Indonesian will see the English text.' : '';
  if (later) {
    const until = Number.isFinite(e) ? ` until ${wibLong(new Date(e))} WIB` : ' WIB and stays until you unpublish it';
    return {
      title: `Schedule this ${what} for ${AUDIENCE_PHRASE[f.audience]}?`,
      body: `It shows from ${wibLong(new Date(s))}${until}. Nothing changes for visitors before then.${noId}`,
      label: 'Schedule',
    };
  }
  return {
    title: `Publish this ${what} to ${AUDIENCE_PHRASE[f.audience]}?`,
    body: `${Number.isFinite(e) ? `It shows from now until ${wibLong(new Date(e))} WIB.` : 'It shows from now and stays until you unpublish it.'}${noId}`,
    label: 'Publish',
  };
}
