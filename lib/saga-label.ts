/**
 * Short card label for the Watch order stage (UX audit 2027-01 M4): a title that starts with the saga's own name
 * plus a separator loses that prefix on the card, so "The Hunger Games: Catching Fire" reads "Catching Fire" and the
 * part that tells the films apart survives the two-line clamp. The full title stays in the panel and aria-label.
 *
 * Generic on purpose: the saga name (without a trailing "(Fox)"-style note) is compared accent- and case-blind, and
 * only a real separator after it counts (":", " - ", " – ", " — "), optionally after "the Movie" / "the Movie 2000".
 * "X-Men", "Star Wars", "X-Men Origins: Wolverine" and "Pokémon 4Ever" are left whole.
 */

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function sagaCardLabel(title: string, sagaName: string): string {
  const name = sagaName.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!name || title.length <= name.length) return title;
  if (fold(title.slice(0, name.length)) !== fold(name)) return title;
  const rest = title.slice(name.length);
  const m = /^(?:\s+the\s+movie(?:\s+\d+)?)?\s*(?::|\s[-–—])\s*/i.exec(rest);
  if (!m) return title;
  const short = rest.slice(m[0].length).trim();
  // "One Piece: The Movie" would read as just "The Movie"
  return short.length >= 2 && !/^the movie$/i.test(short) ? short : title;
}
