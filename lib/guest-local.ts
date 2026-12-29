/**
 * What this browser keeps about a visitor's requests, and how it is forgotten.
 *
 * `surflix_guest_info` ({ name, guestId }) is written after a request or remark is sent, so the server
 * can adopt a pre-account history on the first signed-in request. It must never outlive the session that
 * wrote it: on a shared computer the next person would otherwise see the last person's requests
 * (IA-V3 §10.5, QA M1). Signed out, no page reads it to fetch requests.
 *
 * `surflix_had_viewer` marks that a viewer session existed in this browser. When the next load finds
 * no session (it ended in Jellyfin, or it expired), the local data is cleared then too.
 */

export const GUEST_INFO_KEY = 'surflix_guest_info';
const SEEN_STATUS_KEY = 'surflix_request_seen_status';
const HAD_VIEWER_KEY = 'surflix_had_viewer';

/** Remove every trace of the account's requests from this browser. Safe to call anywhere. */
export function clearLocalGuestData() {
  try {
    localStorage.removeItem(GUEST_INFO_KEY);
    localStorage.removeItem(SEEN_STATUS_KEY);
    localStorage.removeItem(HAD_VIEWER_KEY);
  } catch {}
}

export function markViewerSeen() {
  try {
    localStorage.setItem(HAD_VIEWER_KEY, '1');
  } catch {}
}

export function hadViewer(): boolean {
  try {
    return localStorage.getItem(HAD_VIEWER_KEY) === '1';
  } catch {
    return false;
  }
}
