/**
 * The A–Z letter of a title (leading The/A/An and accents ignored), used by the Connections index
 * (components/connections/v2/connections-index.tsx). The v1 TitleIndex list that lived here was removed with
 * the rollout flags (2027-01).
 */

export function letterOf(title: string) {
  const t = title.replace(/^(the|a|an)\s+/i, '').normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const c = t.replace(/^[^A-Za-z0-9]+/, '').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
}
