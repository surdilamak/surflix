/** Where the admin login goes after signing in: only same-site admin paths (no //host, no backslash, not the login itself). */
export function safeAdminNext(raw: string | null | undefined): string | null {
  if (!raw || !/^\/admin(\/|\?|$)/.test(raw) || /[\\\s]/.test(raw) || raw.startsWith('/admin/login')) return null;
  return raw;
}
