/**
 * Notification message templates for status changes, in two languages.
 * Used in hooks/use-request-polling.ts (in-page) + web push (server, lib/push.ts).
 * The payload carries text in two languages in `i18n`; the sender chooses via pickNotifLang().
 */


export type NotifLang = 'en' | 'id';

export interface NotifPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** text per language; title/body above = Indonesian (old behavior) */
  i18n?: Record<NotifLang, { title: string; body: string }>;
}

type Text = { title: string; body: string };

export function buildStatusChangeNotif(opts: {
  title: string;
  status: string;
  previousStatus?: string;
  adminNote?: string | null;
}): NotifPayload | null {
  const { title, status, adminNote } = opts;

  let en: Text;
  let id: Text;
  switch (status) {
    case 'AVAILABLE':
      // pointer-neutral (UX audit 2027-01 m10), same words as the bell (pb.notif.b.request_available)
      en = { title: `${title} is ready to watch`, body: 'Open it to play.' };
      id = { title: `${title} siap ditonton`, body: 'Buka untuk menonton.' };
      break;
    case 'PARTIALLY_AVAILABLE':
      en = { title: `${title} is partly ready`, body: 'Some episodes are ready to watch.' };
      id = { title: `${title} sebagian siap`, body: 'Beberapa episode sudah bisa ditonton.' };
      break;
    case 'PROCESSING':
      en = { title: `${title} is downloading`, body: 'We will notify you again when it is ready.' };
      id = { title: `${title} sedang diunduh`, body: 'Kamu akan diberi tahu lagi saat siap ditonton.' };
      break;
    case 'ON_SCHEDULE':
      en = { title: `${title} was approved`, body: 'It is queued for download.' };
      id = { title: `${title} disetujui`, body: 'Sedang antre untuk diunduh.' };
      break;
    case 'REJECTED':
      en = { title: `${title} was declined`, body: adminNote ? `Note: ${adminNote}` : "See the admin's note in My requests." };
      id = { title: `${title} ditolak`, body: adminNote ? `Catatan: ${adminNote}` : 'Lihat catatan admin di Request saya.' };
      break;
    case 'FAILED':
      en = { title: `${title} is delayed`, body: 'Something went wrong on our side. The admin will retry.' };
      id = { title: `${title} tertunda`, body: 'Ada kendala di sisi kami. Admin akan mencoba lagi.' };
      break;
    default:
      return null;
  }
  return { title: id.title, body: id.body, url: '/me/requests', tag: `status-${status}`, i18n: { en, id } };
}

/** Pick the text for the language; without i18n it falls back to the default title/body. */
export function pickNotifLang(p: NotifPayload, lang: NotifLang): NotifPayload {
  const t = p.i18n?.[lang];
  const { i18n: _drop, ...rest } = p;
  return t ? { ...rest, title: t.title, body: t.body } : rest;
}

// ── Inbox notifications (lib/notifications.ts) ──────────────────────────────────────────

/** Inbox item types. Marfy renders these; keep in step with .planning/api/API-CONTRACT.md. */
export type NotificationType =
  | 'request_approved'
  | 'request_rejected'
  | 'request_processing'
  | 'request_partial'
  | 'request_available'
  | 'request_failed'
  | 'follow_available'
  | 'follow_cancelled';

const STATUS_TO_TYPE: Record<string, NotificationType> = {
  ON_SCHEDULE: 'request_approved',
  APPROVED: 'request_approved',
  REJECTED: 'request_rejected',
  PROCESSING: 'request_processing',
  PARTIALLY_AVAILABLE: 'request_partial',
  AVAILABLE: 'request_available',
  FAILED: 'request_failed',
};

export function notificationTypeForStatus(status: string): NotificationType | null {
  return STATUS_TO_TYPE[status] ?? null;
}

/** Text for an inbox item in both languages (also used as the push payload). */
export function buildInboxText(opts: {
  type: NotificationType;
  title: string;
  note?: string | null;
  url: string;
  tag: string;
}): NotifPayload {
  const { type, title, note, url, tag } = opts;
  if (type === 'follow_cancelled') {
    const en = { title: `${title} was closed`, body: 'The request was closed, so it will not be added for now. You can request it again.' };
    const id = { title: `${title} ditutup`, body: 'Request-nya ditutup, jadi belum akan ditambahkan. Kamu bisa request lagi.' };
    return { title: id.title, body: id.body, url, tag, i18n: { en, id } };
  }
  if (type === 'follow_available') {
    const en = { title: `${title} is ready to watch`, body: 'A title you asked about is ready.' };
    const id = { title: `${title} siap ditonton`, body: 'Judul yang kamu tanyakan sudah siap.' };
    return { title: id.title, body: id.body, url, tag, i18n: { en, id } };
  }
  const status = Object.keys(STATUS_TO_TYPE).find((s) => STATUS_TO_TYPE[s] === type && s !== 'APPROVED')!;
  const base = buildStatusChangeNotif({ title, status, adminNote: note })!;
  return { ...base, url, tag };
}
