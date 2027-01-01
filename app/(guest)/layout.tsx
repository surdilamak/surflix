/**
 * Guest layout (server): fonts, the Hub CSS and the active announcements. The chrome itself lives in
 * the client GuestShell.
 */
import localFont from 'next/font/local';
import './request.css';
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
  // null when nothing is active; the shell then renders no banner or pop-up
  const ann = await getAnnouncementData();
  return (
    <div
      className="rq-root flex min-h-svh flex-col"
      style={{ ['--rq-font' as string]: font.style.fontFamily, ['--sb-font' as string]: font.style.fontFamily }}
    >
      <GuestShell {...(ann ? { ann } : {})}>
        {children}
      </GuestShell>
    </div>
  );
}
