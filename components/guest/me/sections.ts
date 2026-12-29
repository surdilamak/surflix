/** My Surflix sections (shared by the server route and the client page; no 'use client' here). */
export type MeSectionKey = 'requests' | 'following' | 'watch-later' | 'settings';
export const ME_SECTIONS: Array<{ key: MeSectionKey; label: string }> = [
  { key: 'requests', label: 'hub.me.section.requests' },
  { key: 'following', label: 'hub.me.section.following' },
  { key: 'watch-later', label: 'hub.me.section.later' },
  { key: 'settings', label: 'hub.me.section.settings' },
];
