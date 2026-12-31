/**
 * WatchLink: a link that opens the title in Jellyfin, only for a signed-in viewer.
 *
 * Anonymous visitors (and visitors while the session is still loading) never get the Jellyfin URL
 * in the page: the same element looks identical but opens the sign-in dialog instead. For a text
 * button pass `signInText` ("Sign in to watch"); for a poster, leave it out and only the click changes.
 *
 * Play everywhere (PLAN sso-direct-play): pass `item` (the Jellyfin id) for a link that opens one title, and
 * `playTitle` for its name. With the handoff on, signed in, the link becomes /api/watch?item=…&back=<this page>
 * in the SAME tab, named "Play {title}", and shows `playChildren` (if given) instead of `children`. With the
 * handoff off nothing changes: the same element as before, to the byte. The rule lives in lib/play-link.ts.
 */
'use client';

import { useLang } from './lang-provider';
import { useViewer } from './viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { ArrowUpRight } from 'lucide-react';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { isSameTabPlay, titlePlayHref } from '@/lib/play-link';

export function WatchLink({
  href,
  className,
  children,
  signInText,
  item,
  playTitle,
  playChildren,
  ...rest
}: Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  signInText?: string;
  /** the Jellyfin id of the one title this link opens (omit for links to the Jellyfin home) */
  item?: string | null;
  /** with the handoff on, the link's name is "Play {playTitle}" */
  playTitle?: string;
  /** with the handoff on, shown instead of `children` (text buttons: "Play", no ↗) */
  playChildren?: React.ReactNode;
}) {
  const viewer = useViewer();
  const { t } = useLang();
  const config = useAppConfig();
  // IA v3 (T19, copy deck D1): signed out, a text Watch button says "Account needed" (not "Sign in to
  // watch"); the click opens the sign-in dialog, which offers Get access for people without an account
  const one = useOneDomain();
  const outText = one && signInText ? t('hub.ql.chip.account') : signInText;
  if (viewer.status === 'in') {
    const play = item ? titlePlayHref(item, config, href) : href;
    if (isSameTabPlay(play)) {
      return (
        <a
          {...rest}
          className={className}
          href={play}
          aria-label={playTitle ? t('hub.title.play.aria', { title: playTitle }) : rest['aria-label']}
        >
          {playChildren ?? children}
        </a>
      );
    }
    return (
      <a {...rest} className={className} href={href} target="_blank" rel="noopener">
        {children}
      </a>
    );
  }
  return (
    <a
      {...rest}
      className={className}
      href="#"
      role="button"
      onClick={(e) => {
        e.preventDefault();
        viewer.openLogin('watch');
      }}
    >
      {viewer.status === 'out' ? (outText ?? children) : children}
    </a>
  );
}

/**
 * Convenience for text buttons: translated "Sign in to watch" while signed out. With `item` and `title`, the
 * handoff turns it into "Play" (same tab, no ↗, named "Play {title}"); `arrow` draws the ↗ only off the handoff.
 */
export function WatchButton({
  href,
  className = 'ref-btn',
  children,
  item,
  title,
  arrow,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
  item?: string | null;
  title?: string;
  arrow?: boolean;
}) {
  const { t } = useLang();
  return (
    <WatchLink
      href={href}
      className={className}
      signInText={t('viewer.watchSignin')}
      item={item}
      playTitle={title}
      playChildren={t('hub.home3.play')}
    >
      {children}
      {arrow && <ArrowUpRight aria-hidden="true" />}
    </WatchLink>
  );
}
