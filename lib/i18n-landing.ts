/**
 * Landing dictionary (`lp.*` keys). Landing is a server component: the language is read from the cookie
 * `surflix_lang` (shared with Request Hub and Reference), so the first HTML is already in the chosen language.
 */
type Dict = Record<string, string>;

export const landingEn: Dict = {
  'lp.meta.title': 'Surflix: a private cinema for friends and family',
  'lp.meta.desc': 'Hand-picked films and series to watch, a request desk for what is missing, and a map of how titles connect. No ads, and your data is never sold.',
  'lp.rel.homage': 'Homage',
  'lp.rel.inspired': 'Inspired',
  'lp.rel.visual': 'Borrowed look',
  'lp.rel.remake': 'Remake',
};

export const landingId: Dict = {
  'lp.meta.title': 'Surflix: bioskop pribadi untuk teman dan keluarga',
  'lp.meta.desc': 'Film dan serial pilihan untuk ditonton, meja request untuk yang belum ada, dan peta hubungan antar judul. Tanpa iklan, dan datamu tidak pernah dijual.',
  'lp.rel.homage': 'Penghormatan',
  'lp.rel.inspired': 'Terinspirasi',
  'lp.rel.visual': 'Tampilan pinjaman',
  'lp.rel.remake': 'Remake',
};
