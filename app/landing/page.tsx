/**
 * `/` for a visitor without a session cookie (the middleware rewrites the apex `/` here). It renders the same
 * Home v3 as app/(guest)/page.tsx, in the same Hub chrome, so `/` is one page for both states (IA v3).
 */
import { HomeV3Page } from '@/components/guest/home-v3-page';
import { GuestShell } from '@/components/guest/guest-shell';
import { getAnnouncementData } from '@/lib/announcements-slot';
import '../(guest)/request.css';

export const dynamic = 'force-dynamic';

export default async function LandingPage({ searchParams }: { searchParams?: Promise<{ lcday?: string }> }) {
  const ann = await getAnnouncementData();
  return (
    <div className="rq-root flex min-h-svh flex-col">
      {/* hint "out": the middleware sends only cookie-less visitors here, so the bar can pick its look before
          the viewer check answers. */}
      <GuestShell hint="out" {...(ann ? { ann } : {})}>
        <HomeV3Page lcday={(await searchParams)?.lcday} />
      </GuestShell>
    </div>
  );
}
