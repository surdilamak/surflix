/**
 * Guest layout (server): fonts, the Hub CSS, and the IA stage 2 nav flag. The chrome itself lives in
 * the client GuestShell; without the flag it renders exactly the v1 bar and footer.
 */
import localFont from 'next/font/local';
import './request.css';
import { navV2 } from '@/lib/nav-flag';
import { GuestShell } from '@/components/guest/guest-shell';
import { getAnnouncementData } from '@/lib/announcements-slot';

// Fonts are vendored in the repo so the build does not need to fetch them from Google.
// Fetching at build time broke CI three times in one day.
// Both are variable fonts under the OFL license; one file covers the whole weight range.
const font = localFont({
  src: '../../public/fonts/bricolage-var-latin.woff2',
  weight: '400 600',
  display: 'swap',
});

export default async function GuestLayout({ children }: { children: React.ReactNode }) {
  const v2 = await navV2();
  // ONE_DOMAIN + something active only; otherwise null and the shell renders as before
  const ann = await getAnnouncementData();
  return (
    <div
      className="rq-root flex min-h-svh flex-col"
      style={{ ['--rq-font' as string]: font.style.fontFamily, ['--sb-font' as string]: font.style.fontFamily }}
    >
      <GuestShell v2={v2} {...(ann ? { ann } : {})}>
        {children}
      </GuestShell>
    </div>
  );
}
