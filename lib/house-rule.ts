/**
 * House rule (IA-V3 §10): titles made in Indonesia cannot be requested. The country data comes from TMDB through
 * Jellyseerr: movies carry `productionCountries` [{ iso_3166_1 }], series carry `originCountry` ["ID"].
 * Both are read, because either can be missing on an older Jellyseerr response.
 */
export const HOUSE_RULE_COUNTRY = 'ID';

/** Upper-case ISO 3166-1 codes of the countries a title was made in, without duplicates. */
export function originCountriesOf(detail: any): string[] {
  const out = new Set<string>();
  const add = (v: unknown) => {
    if (typeof v === 'string' && /^[A-Za-z]{2}$/.test(v)) out.add(v.toUpperCase());
  };
  for (const c of detail?.originCountry ?? []) add(c);
  for (const c of detail?.originCountries ?? []) add(c);
  for (const c of detail?.productionCountries ?? []) add(c?.iso_3166_1 ?? c?.iso31661);
  return [...out];
}

export function isHouseRuleBlocked(countries: string[]): boolean {
  return countries.includes(HOUSE_RULE_COUNTRY);
}
