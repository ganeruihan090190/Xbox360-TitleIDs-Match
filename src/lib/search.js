// Logika pencarian, filter, sort, dan facet count — murni (tanpa DOM), gampang dites.

import { escapeRegExp, normalizeText } from './utils.js';

export const PAGE_SIZE = 60;
export const MAX_COMPARE = 3;

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevansi' },
  { value: 'name-asc', label: 'Nama A–Z' },
  { value: 'name-desc', label: 'Nama Z–A' },
  { value: 'id-asc', label: 'Title ID' },
];

export const FILTER_KEYS = ['region', 'rating', 'media', 'publisher'];

// Urutan tampilan opsi filter. Nilai yang tidak ada di sini tetap ditampilkan di bawahnya.
export const REGION_VALUES = ['USA / Canada', 'Japan', 'PAL'];
export const RATING_VALUES = ['E - Everyone', 'T - Teen', 'M - Mature', 'RP - ALL'];
export const MEDIA_VALUES = ['XBOX DVD', 'Chihiro_MEDIA_BOARD + XBOX DVD', 'NONSECURE_MODE? + XBOX DVD', 'CD'];

export function emptyFilters() {
  return { region: [], rating: [], media: [], publisher: [] };
}

/** Tambahkan field pencarian ter-normalisasi ke tiap title (sekali di awal). */
export function prepareTitles(titles) {
  return titles.map((title) => ({
    ...title,
    _id: title.id.toLowerCase(),
    _name: normalizeText(title.name),
    _alt: normalizeText([...(title.alias ?? []), ...(title.aka ?? [])].join(' | ')),
    _pub: normalizeText(title.publisher ?? ''),
  }));
}

export function parseQuery(query) {
  const raw = String(query ?? '').trim();
  const normalized = normalizeText(raw);
  const tokens = normalized
    ? normalized.split(' ').map((text) => ({
        text,
        wordRe: new RegExp(`(^| )${escapeRegExp(text)}`),
      }))
    : [];
  return { raw, normalized, tokens, compact: raw.toLowerCase().replace(/\s+/g, '') };
}

function scoreTitle(title, q) {
  if (q.tokens.length === 0) return 0;

  let score = 0;
  const compact = q.compact;
  if (compact && /^[0-9a-f]+$/.test(compact)) {
    if (title._id === compact) score += 2000;
    else if (title._id.startsWith(compact)) score += 900;
    else if (title._id.includes(compact)) score += 450;
  }

  for (const token of q.tokens) {
    let best = 0;
    const t = token.text;

    // Token hanya dicocokkan ke Title ID kalau cukup panjang & berbentuk hex,
    // supaya token pendek seperti "2" tidak cocok ke digit ID sembarang.
    if (t.length >= 4 && /^[0-9a-f]+$/.test(t)) {
      if (title._id.startsWith(t)) best = Math.max(best, 600);
      else if (title._id.includes(t)) best = Math.max(best, 280);
    }

    if (title._name === t) best = Math.max(best, 850);
    else if (title._name.startsWith(t)) best = Math.max(best, 650);
    else if (token.wordRe.test(title._name)) best = Math.max(best, 540);
    else if (title._name.includes(t)) best = Math.max(best, 380);

    if (title._alt.includes(t)) best = Math.max(best, 210);
    if (title._pub.includes(t)) best = Math.max(best, 140);

    if (best === 0) return -1; // semua token wajib cocok (AND)
    score += best;
  }

  // Nama lebih pendek = biasanya lebih relevan untuk query yang sama.
  return score - Math.min(title._name.length, 80) * 0.25;
}

/** Tahap 1: query + hanya-favorit. Mengembalikan [{ title, score }]. */
export function searchTitles(titles, query, { favoritesOnly = false, favoritesSet = new Set() } = {}) {
  const q = parseQuery(query);
  const out = [];
  for (const title of titles) {
    if (favoritesOnly && !favoritesSet.has(title.id)) continue;
    const score = scoreTitle(title, q);
    if (score < 0) continue;
    out.push({ title, score });
  }
  return out;
}

/** Filter metadata. ID yang hanya ada di JSON tidak punya metadata → tersaring saat filter aktif. */
export function passesFilters(title, filters) {
  if (filters.region?.length && !filters.region.some((v) => (title.regions ?? []).includes(v))) return false;
  if (filters.rating?.length && !filters.rating.some((v) => (title.ratings ?? []).includes(v))) return false;
  if (filters.media?.length && !filters.media.some((v) => (title.mediaTypes ?? []).includes(v))) return false;
  if (filters.publisher?.length && !filters.publisher.includes(title.publisher ?? '')) return false;
  return true;
}

function increment(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * Hitungan per opsi filter. Untuk tiap kategori, hitungan mencerminkan
 * query + favorit + filter kategori LAIN (standar faceted search).
 * Return: { region: Map, rating: Map, media: Map, publisher: Map }
 */
export function facetCounts(matches, filters) {
  const counts = {
    region: new Map(),
    rating: new Map(),
    media: new Map(),
    publisher: new Map(),
  };

  for (const { title } of matches) {
    if (passesFilters(title, { ...filters, region: [] })) {
      for (const v of title.regions ?? []) increment(counts.region, v);
    }
    if (passesFilters(title, { ...filters, rating: [] })) {
      for (const v of title.ratings ?? []) increment(counts.rating, v);
    }
    if (passesFilters(title, { ...filters, media: [] })) {
      for (const v of title.mediaTypes ?? []) increment(counts.media, v);
    }
    if (passesFilters(title, { ...filters, publisher: [] }) && title.publisher) {
      increment(counts.publisher, title.publisher);
    }
  }

  return counts;
}

/** Tahap 2: filter + sort. Return array title (bukan wrapper skor). */
export function buildResults(matches, filters, sort = 'relevance') {
  const filtered = matches.filter(({ title }) => passesFilters(title, filters));

  const byName = (a, b) =>
    a.title.name.localeCompare(b.title.name, 'id', { sensitivity: 'base' }) ||
    a.title.id.localeCompare(b.title.id);

  filtered.sort((a, b) => {
    switch (sort) {
      case 'name-asc':
        return byName(a, b);
      case 'name-desc':
        return byName(b, a);
      case 'id-asc':
        return a.title.id.localeCompare(b.title.id);
      case 'relevance':
      default:
        if (b.score !== a.score) return b.score - a.score;
        return byName(a, b);
    }
  });

  return filtered.map(({ title }) => title);
}

export function activeFilterChips(filters, favoritesOnly = false) {
  const chips = [];
  const labels = { region: 'Region', rating: 'Rating', media: 'Media', publisher: 'Publisher' };
  for (const category of FILTER_KEYS) {
    for (const value of filters[category] ?? []) {
      chips.push({
        category,
        value,
        label: `${labels[category]}: ${value}`,
      });
    }
  }
  if (favoritesOnly) chips.push({ category: 'favorites', value: '1', label: 'Hanya favorit' });
  return chips;
}

export function countActiveFilters(filters, favoritesOnly = false) {
  return (
    FILTER_KEYS.reduce((total, key) => total + (filters[key]?.length ?? 0), 0) + (favoritesOnly ? 1 : 0)
  );
}
