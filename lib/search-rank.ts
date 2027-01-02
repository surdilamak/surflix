/**
 * Client re-rank for the bar's search suggestions (UX audit 2027-01 M6). The upstream order is relevance as TMDB
 * sees it, which put "Guardians of the Galaxy Vol. 2" above "Dune" for the query "dune". The first row is what
 * people press Enter on, so it has to be the obvious match:
 *   1. exact title match, 2. title starts with the query, 3. a word of the title starts with the query (every word
 *   of the query, for multi-word queries), 4. the rest.
 * Ties: on Surflix first, then the upstream order (the sort is stable). Accent- and case-blind.
 */

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function tier(title: string, q: string): number {
  const t = fold(title);
  if (!q || !t) return 3;
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  const words = t.split(' ');
  if (q.split(' ').every((w) => words.some((x) => x.startsWith(w)))) return 2;
  return 3;
}

export function rankSuggestions<T extends { title: string; onSurflix: boolean }>(items: T[], query: string): T[] {
  const q = fold(query);
  return items
    .map((item, i) => ({ item, i, tier: tier(item.title, q) }))
    .sort((a, b) => a.tier - b.tier || Number(b.item.onSurflix) - Number(a.item.onSurflix) || a.i - b.i)
    .map((x) => x.item);
}
