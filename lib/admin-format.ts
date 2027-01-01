/** Formats and status maps used by the admin pages. */

export function ago(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Status pill tones (ADMIN-DIRECTION §3.2): neutral, info (blue), live (green), warn (yellow), bad (red), done (ring). */
export type Tone = 'green' | 'blue' | 'yellow' | 'red' | 'done' | 'neutral';

export const REQUEST_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING_ADMIN: { label: 'Pending', tone: 'yellow' },
  APPROVED: { label: 'Approved', tone: 'blue' },
  ON_SCHEDULE: { label: 'Queued', tone: 'neutral' },
  PROCESSING: { label: 'Downloading', tone: 'blue' },
  PARTIALLY_AVAILABLE: { label: 'Partial', tone: 'green' },
  AVAILABLE: { label: 'Available', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  FAILED: { label: 'Failed', tone: 'red' },
};

export const CONNECTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  APPROVED: { label: 'Live', tone: 'green' },
  PENDING_REVIEW: { label: 'Waiting', tone: 'yellow' },
  REJECTED: { label: 'Rejected', tone: 'red' },
};

export const REJECT_REASONS = [
  'Already in the library',
  'Not available right now',
  'Indonesian titles are not accepted',
  'Duplicate of another request',
];

/* ── WIB (Asia/Jakarta, +07:00): every admin date-time is entered and shown in WIB, whatever the browser's zone ── */
const WIB_OFFSET_MS = 7 * 3600_000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');

/** The WIB wall-clock parts of an instant (computed from UTC, so the browser's zone never matters). */
export function wibParts(d: Date) {
  const w = new Date(d.getTime() + WIB_OFFSET_MS);
  return { y: w.getUTCFullYear(), mo: w.getUTCMonth(), d: w.getUTCDate(), h: w.getUTCHours(), mi: w.getUTCMinutes(), wd: w.getUTCDay() };
}

/** "3 Jan, 09:00" (table cells; "WIB" sits in the column header). Adds the year when it is not this year. */
export function wibShort(iso: string | Date | null | undefined, withTime = true): string {
  if (!iso) return '';
  const p = wibParts(new Date(iso));
  const year = p.y !== wibParts(new Date()).y ? ` ${p.y}` : '';
  return `${p.d} ${MON[p.mo]}${year}${withTime ? `, ${pad(p.h)}:${pad(p.mi)}` : ''}`;
}

/** "Fri 3 Jan, 09:00" (sentences; add " WIB" where the sentence ends the time). */
export function wibLong(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const p = wibParts(new Date(iso));
  const year = p.y !== wibParts(new Date()).y ? ` ${p.y}` : '';
  return `${DAY[p.wd]} ${p.d} ${MON[p.mo]}${year}, ${pad(p.h)}:${pad(p.mi)}`;
}

/** Full date and time for a `title` tooltip: "Fri 3 Jan 2027, 09:00 WIB". */
export function wibTitle(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const p = wibParts(new Date(iso));
  return `${DAY[p.wd]} ${p.d} ${MON[p.mo]} ${p.y}, ${pad(p.h)}:${pad(p.mi)} WIB`;
}

/** <input type="datetime-local"> value ("2027-01-03T09:00") for an instant, in WIB. */
export function toWibInput(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const p = wibParts(new Date(iso));
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** The ISO string with +07:00 for a datetime-local value read as WIB ("2027-01-03T09:00" -> "2027-01-03T09:00:00+07:00"). */
export function fromWibInput(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  return `${v.slice(0, 16)}:00+07:00`;
}

/** "2 days 15 h", "3 h 20 min", "45 min". */
export function span(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d} day${d === 1 ? '' : 's'}${h ? ` ${h} h` : ''}`;
  if (h > 0) return `${h} h${m ? ` ${m} min` : ''}`;
  return `${m} min`;
}
