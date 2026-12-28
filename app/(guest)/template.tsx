/**
 * Request Hub page transition: a short fade-in when moving between pages inside the Hub (client-side
 * navigation). A template is mounted again on every navigation, unlike a layout. The very first load is
 * skipped because the browser already crossfades full page loads (see portal-bar.css).
 *
 * The "first mount" flag lives only in the browser. On the server it was module state shared by every
 * request, so after the first render the server sent `rq-page-in` while the hydrating client did not:
 * a hydration mismatch on every full page load.
 */
'use client';

import { useEffect, useRef } from 'react';

let hydrated = false;

export default function GuestTemplate({ children }: { children: React.ReactNode }) {
  // server and the hydrating client both render without the class; mounts after the first effect animate
  const animate = useRef(typeof window !== 'undefined' && hydrated).current;
  useEffect(() => {
    hydrated = true;
  }, []);
  return <div className={animate ? 'rq-page-in' : undefined}>{children}</div>;
}
