import { escapeHtml, formatNumber, highlight } from '../lib/utils.js';
import { activeFilterChips, MAX_COMPARE } from '../lib/search.js';
import { icon } from './icons.js';

const RATING_DOTS = [
  [/^E\b|Everyone/i, 'bg-emerald-400'],
  [/^T\b|Teen/i, 'bg-amber-400'],
  [/^M\b|Mature/i, 'bg-rose-400'],
];

function ratingDot(rating) {
  for (const [pattern, cls] of RATING_DOTS) {
    if (pattern.test(rating)) return cls;
  }
  return 'bg-zinc-400';
}

function regionSummary(regions = []) {
  if (!regions.length) return '';
  if (regions.length >= 3) return 'Semua region';
  return regions.join(' + ');
}

function ratingPill(rating) {
  return `<span class="inline-flex items-center gap-1 rounded-full border border-border bg-bg/50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted">
    <span class="size-1.5 rounded-full ${ratingDot(rating)}"></span>${escapeHtml(rating)}
  </span>`;
}

function badges(title) {
  const out = [];
  if (title.hasDetail) out.push('<span class="badge badge-lime">Lengkap</span>');
  else out.push('<span class="badge" title="Hanya ada di daftar ID (JSON), belum ada detail teknis">Dasar</span>');
  if (title.variantsCount > 1) out.push(`<span class="badge">${title.variantsCount} varian</span>`);
  return out.join('');
}

function renderResultCard(title, { selected, active, favorite, compare, compareDisabled, tokens }) {
  const id = escapeHtml(title.id);
  const safeName = escapeHtml(title.name);
  const idHtml = highlight(title.id, tokens);
  const nameHtml = highlight(title.name, tokens);
  const publisherHtml = title.publisher ? highlight(title.publisher, tokens) : '';
  const rating = title.ratings?.[0];
  const regions = regionSummary(title.regions ?? []);

  return `<div class="result-item relative" data-result-id="${id}">
    <button
      type="button"
      data-action="select-title"
      data-id="${id}"
      aria-pressed="${selected}"
      class="result-card ${selected ? 'is-selected' : ''} ${active ? 'is-active' : ''}"
    >
      <span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-bg/50 text-lime/80" aria-hidden="true">
        ${icon('gamepad', 'size-4')}
      </span>
      <span class="min-w-0 flex-1">
        <span class="flex flex-wrap items-center gap-1.5">
          <span class="font-mono text-[13px] font-semibold tracking-wide text-lime">${idHtml}</span>
          ${badges(title)}
        </span>
        <span class="mt-1 block text-[15px] font-medium leading-snug text-text">${nameHtml}</span>
        <span class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          ${
            title.publisher
              ? `<span class="min-w-0 max-w-full truncate">${publisherHtml}</span>`
              : '<span class="text-faint">Hanya ID · tanpa metadata</span>'
          }
          ${rating ? ratingPill(rating) : ''}
          ${regions ? `<span class="text-[11px] text-faint">${escapeHtml(regions)}</span>` : ''}
        </span>
      </span>
    </button>
    <div class="absolute right-2.5 top-2.5 z-10 flex items-center gap-0.5">
      <button
        type="button"
        data-action="toggle-compare"
        data-id="${id}"
        aria-pressed="${compare}"
        aria-label="${compare ? 'Hapus dari perbandingan' : 'Tambahkan ke perbandingan'}: ${safeName}"
        title="${compare ? 'Hapus dari compare' : compareDisabled ? `Maksimal ${MAX_COMPARE} judul untuk compare` : 'Tambah ke compare'}"
        class="card-action ${compare ? 'is-compare' : ''}"
        ${compareDisabled && !compare ? 'disabled' : ''}
      >${icon('compare', 'size-4')}</button>
      <button
        type="button"
        data-action="toggle-favorite"
        data-id="${id}"
        aria-pressed="${favorite}"
        aria-label="${favorite ? 'Hapus dari favorit' : 'Tambahkan ke favorit'}: ${safeName}"
        title="${favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}"
        class="card-action ${favorite ? 'is-favorite' : ''}"
      >${icon(favorite ? 'starFill' : 'star', 'size-4')}</button>
    </div>
  </div>`;
}

function emptyState({ favoritesOnly, hasQuery, hasFilters, query }) {
  if (favoritesOnly && !hasQuery && !hasFilters) {
    return `<div class="empty-state">
      <span class="empty-icon">${icon('star', 'size-6')}</span>
      <h3 class="mt-3 text-base font-semibold text-text">Belum ada favorit</h3>
      <p class="mt-1 max-w-sm text-sm text-muted">Tandai judul dengan ikon bintang supaya tersimpan di sini. Favorit disimpan di browser ini saja.</p>
      <button type="button" data-action="reset-all" class="btn btn-ghost mt-4">${icon('list', 'size-4')} Jelajahi semua judul</button>
    </div>`;
  }

  const title = favoritesOnly ? 'Tidak ada favorit yang cocok' : 'Tidak ada judul yang cocok';
  const desc = hasQuery
    ? `Tidak ada hasil untuk “${escapeHtml(query.trim())}”${hasFilters ? ' dengan filter yang aktif' : ''}. Coba Title ID lain, potongan nama, atau longgarkan filternya.`
    : 'Coba longgarkan atau reset filter yang aktif.';

  return `<div class="empty-state">
    <span class="empty-icon">${icon('search', 'size-6')}</span>
    <h3 class="mt-3 text-base font-semibold text-text">${title}</h3>
    <p class="mt-1 max-w-md text-sm text-muted">${desc}</p>
    <button type="button" data-action="reset-all" class="btn btn-primary mt-4">${icon('x', 'size-4')} Reset pencarian &amp; filter</button>
  </div>`;
}

function skeletonCards() {
  const cards = Array.from({ length: 6 })
    .map(
      () => `<div class="rounded-xl border border-border bg-surface/60 p-3.5">
        <div class="flex items-center gap-3">
          <div class="size-8 shrink-0 animate-pulse rounded-lg bg-surface-3"></div>
          <div class="min-w-0 flex-1 space-y-2">
            <div class="h-3 w-24 animate-pulse rounded bg-surface-3"></div>
            <div class="h-4 w-2/3 animate-pulse rounded bg-surface-3"></div>
            <div class="h-3 w-1/2 animate-pulse rounded bg-surface-3"></div>
          </div>
        </div>
      </div>`
    )
    .join('');
  return `<div class="space-y-2" aria-hidden="true">${cards}</div>
    <p class="sr-only" role="status">Memuat data Title ID…</p>`;
}

/**
 * Isi panel hasil (daftar kartu / skeleton / error / empty state).
 * @param {object} state state aplikasi dari main.js
 * @param {{ tokens: string[], favoritesSet: Set<string>, compareSet: Set<string> }} ctx
 */
export function renderResultsBody(state, { tokens, favoritesSet, compareSet }) {
  if (state.status === 'loading') return skeletonCards();

  if (state.status === 'error') {
    return `<div class="empty-state">
      <span class="empty-icon text-danger">${icon('alert', 'size-6')}</span>
      <h3 class="mt-3 text-base font-semibold text-text">Gagal memuat data</h3>
      <p class="mt-1 max-w-md text-sm text-muted">Katalog Title ID tidak bisa dimuat${state.error ? ` (${escapeHtml(state.error)})` : ''}. Pastikan file <code class="font-mono text-xs text-lime">public/data/catalog.json</code> ada, lalu coba lagi.</p>
      <button type="button" data-action="retry-catalog" class="btn btn-primary mt-4">${icon('arrowUpDown', 'size-4')} Coba lagi</button>
    </div>`;
  }

  if (state.results.length === 0) {
    return emptyState({
      favoritesOnly: state.favoritesOnly,
      hasQuery: state.query.trim() !== '',
      hasFilters: ['region', 'rating', 'media', 'publisher'].some((k) => state.filters[k].length > 0),
      query: state.query,
    });
  }

  const visible = state.results.slice(0, state.visibleCount);
  const remaining = state.results.length - visible.length;

  const cards = visible
    .map((title, index) =>
      renderResultCard(title, {
        selected: state.selectedId === title.id,
        active: state.activeIndex === index,
        favorite: favoritesSet.has(title.id),
        compare: compareSet.has(title.id),
        compareDisabled: compareSet.size >= MAX_COMPARE,
        tokens,
      })
    )
    .join('');

  return `<div class="space-y-2" role="list" aria-label="Hasil pencarian">${cards}</div>
    ${
      remaining > 0
        ? `<button type="button" data-action="load-more" class="btn btn-ghost mt-3 w-full justify-center py-2.5">
            ${icon('plus', 'size-4')} Tampilkan lebih banyak
            <span class="font-mono text-[11px] text-faint">(${formatNumber(remaining)} lagi)</span>
          </button>`
        : ''
    }`;
}

/** Chip filter aktif + tombol reset. Dipakai di toolbar hasil. */
export function renderActiveChips(state) {
  const chips = activeFilterChips(state.filters, state.favoritesOnly);
  if (!chips.length) return '';
  const chipsHtml = chips
    .map(
      (chip) => `<span class="chip">
        <span class="max-w-[16rem] truncate">${escapeHtml(chip.label)}</span>
        <button
          type="button"
          data-action="remove-filter"
          data-category="${chip.category}"
          data-value="${chip.category === 'favorites' ? '1' : escapeHtml(chip.value)}"
          aria-label="Hapus filter ${escapeHtml(chip.label)}"
          class="chip-x"
        >${icon('x', 'size-3')}</button>
      </span>`
    )
    .join('');
  return `<div class="flex flex-wrap items-center gap-1.5">
    ${chipsHtml}
    <button type="button" data-action="reset-all" class="ml-1 text-[11px] font-medium text-lime underline-offset-2 hover:underline">Reset semua</button>
  </div>`;
}
