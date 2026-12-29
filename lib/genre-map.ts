/**
 * TMDB genre ids <-> the genre names Jellyfin stores in `LibraryTitle.genres` (comma list).
 *
 * Movies and TV use different TMDB ids for some genres (TV has "Action & Adventure", "Sci-Fi & Fantasy",
 * "War & Politics"). `genreNames()` returns the Jellyfin names to look for in a given media type and also
 * translates a movie id used on TV and the other way round (28 Action on TV -> "Action & Adventure").
 * `genreIdFor()` does the same for Jellyseerr discover calls, where each endpoint wants its own id.
 */

type MediaType = 'movie' | 'tv';

const MOVIE: Record<number, string[]> = {
  28: ['Action'], 12: ['Adventure'], 16: ['Animation'], 35: ['Comedy'], 80: ['Crime'], 99: ['Documentary'],
  18: ['Drama'], 10751: ['Family'], 14: ['Fantasy'], 36: ['History'], 27: ['Horror'], 10402: ['Music'],
  9648: ['Mystery'], 10749: ['Romance'], 878: ['Science Fiction'], 10770: ['TV Movie'], 53: ['Thriller'],
  10752: ['War'], 37: ['Western'],
};

const TV: Record<number, string[]> = {
  10759: ['Action & Adventure'], 16: ['Animation'], 35: ['Comedy'], 80: ['Crime'], 99: ['Documentary'],
  18: ['Drama'], 10751: ['Family'], 10762: ['Kids'], 9648: ['Mystery'], 10763: ['News'], 10764: ['Reality'],
  10765: ['Sci-Fi & Fantasy'], 10766: ['Soap'], 10767: ['Talk'], 10768: ['War & Politics'], 37: ['Western'],
};

/** A movie genre id seen from TV, and a TV genre id seen from movies. */
const MOVIE_TO_TV: Record<number, number> = { 28: 10759, 12: 10759, 14: 10765, 878: 10765, 10752: 10768 };
const TV_TO_MOVIE: Record<number, number> = { 10759: 28, 10765: 878, 10768: 10752 };

/** The genre id to send to Jellyseerr's discover endpoint for `type`, or null when that type has no such genre. */
export function genreIdFor(id: number, type: MediaType): number | null {
  const table = type === 'movie' ? MOVIE : TV;
  if (table[id]) return id;
  const alt = type === 'movie' ? TV_TO_MOVIE[id] : MOVIE_TO_TV[id];
  return alt ?? null;
}

/** Jellyfin genre names for a TMDB genre id in `type`; empty when unknown. */
export function genreNames(id: number, type: MediaType): string[] {
  const own = genreIdFor(id, type);
  if (own == null) return [];
  const names = (type === 'movie' ? MOVIE : TV)[own] ?? [];
  // A movie id seen from TV that maps to a combined genre also matches the plain name ("Action" on TV).
  const plain = type === 'tv' && MOVIE[id] ? MOVIE[id] : [];
  return Array.from(new Set([...names, ...plain]));
}

/**
 * Prisma `where` fragments matching one genre name inside the comma list "A, B, C" exactly
 * (so "Adventure" does not match "Action & Adventure").
 */
export function genreNameWhere(name: string) {
  return [
    { genres: { equals: name } },
    { genres: { startsWith: `${name},` } },
    { genres: { contains: `, ${name},` } },
    { genres: { endsWith: `, ${name}` } },
  ];
}
