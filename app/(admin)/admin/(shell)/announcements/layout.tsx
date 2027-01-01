/**
 * Shared by the Announcements list and editor. Guests only see announcements on the one-domain site
 * (lib/announcements-slot.ts), so with ONE_DOMAIN off in this environment a quiet note says so (Raka m4).
 * Reads the env (what visitors get), not this browser's `surflix_host` override; read per request, never at build.
 */
import { Info } from 'lucide-react';
import { oneDomainEnv } from '@/lib/one-domain';

export const dynamic = 'force-dynamic';

export default function AnnouncementsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {!oneDomainEnv() && (
        <p className="ad-note ad-muted" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
          <Info aria-hidden="true" style={{ width: 16, height: 16, flex: 'none' }} />
          Announcements show only on the one-domain site; ONE_DOMAIN is off here.
        </p>
      )}
      {children}
    </>
  );
}
