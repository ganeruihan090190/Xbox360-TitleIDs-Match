import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './style.css';

import {
  $,
  $$,
  copyToClipboard,
  debounce,
  downloadTextFile,
  escapeHtml,
  formatNumber,
  highlightTokens,
  toCsv,
} from './lib/utils.js';
import {
  FILTER_KEYS,
  MAX_COMPARE,
  MEDIA_VALUES,
  PAGE_SIZE,
  RATING_VALUES,
  REGION_VALUES,
  SORT_OPTIONS,
  buildResults,
  countActiveFilters,
  emptyFilters,
  facetCounts,
  prepareTitles,
  searchTitles,
} from './lib/search.js';
import { storage } from './lib/storage.js';
import { renderFilters } from './ui/filters.js';
import { renderActiveChips, renderResultsBody as renderResultsListHtml } from './ui/results.js';
import { renderDetail, renderDetailPlaceholder } from './ui/detail.js';
import { renderCompareModal, renderCompareTray } from './ui/compare.js';
import { toast } from './ui/toast.js';
import { icon } from './ui/icons.js';

const BASE = import.meta.env.BASE_URL || '/';
const HISTORY_LIMIT = 8;

const el = {
  headerStats: $('#header-stats'),
  footerStats: $('#footer-stats'),
  searchWrap: $('#search-wrap'),
  searchInput: $('#search-input'),
  searchClear: $('#search-clear'),
  historyDropdown: $('#history-dropdown'),
  filtersDesktop: $('#filters-desktop'),
  filtersMobile: $('#filters-mobile'),
  filterDrawer: $('#filter-drawer'),
  filtersApplyBtn: $('#filters-apply-btn'),
  filterCount: $('#filter-count'),
  resultsCount: $('#results-count'),
  resultsBody: $('#results-body'),
  activeChips: $('#active-chips'),
  btnOpenFilters: $('#btn-open-filters'),
  btnFavorites: $('#btn-favorites'),
  favoritesCount: $('#favorites-count'),
  sortSelect: $('#sort-select'),
  btnExport: $('#btn-export'),
  detailDesktop: $('#detail-desktop'),
  detailDesktopClose: $('#detail-desktop-close'),
  detailDrawer: $('#detail-drawer'),
  detailMobile: $('#detail-mobile'),
  compareTray: $('#compare-tray'),
  modalRoot: $('#modal-root'),
};

const state = {
  status: 'loading', // loading | ready | error
  error: null,
  catalog: [],
  meta: null,
  byId: new Map(),
  filterOptions: {
    region: [...REGION_VALUES],
    rating: [...RATING_VALUES],
    media: [...MEDIA_VALUES],
    publisher: [],
  },
  validValues: {
    region: new Set(),
    rating: new Set(),
    media: new Set(),
    publisher: new Set(),
  },
  details: { status: 'idle', data: null, error: null }, // idle | loading | ready | error
  query: '',
  filters: emptyFilters(),
  favoritesOnly: false,
  sort: 'relevance',
  favorites: [],
  favoritesSet: new Set(),
  compare: [],
  history: [],
  selectedId: null,
  results: [],
  facets: null,
  visibleCount: PAGE_SIZE,
  activeIndex: -1,
  searchTokens: [],
  ui: {
    filterDrawerOpen: false,
    compareOpen: false,
    publisherSearch: '',
    historyOpen: false,
    variantIndex: 0,
  },
};

// ---------------------------------------------------------------------------
// Helper render (dengan memo per elemen supaya tidak render ulang tanpa perlu)
// ---------------------------------------------------------------------------

const lastHtml = new WeakMap();

function setHtml(node, html) {
  if (!node) return false;
  if (lastHtml.get(node) === html) return false;
  lastHtml.set(node, html);
  node.innerHTML = html;
  return true;
}

function uniqueStrings(list) {
  return Array.from(new Set(list));
}

function isDesktopViewport() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;
}

// ---------------------------------------------------------------------------
// Data & state
// ---------------------------------------------------------------------------

function buildCatalogFacets(catalog) {
  const actual = {
    region: new Set(),
    rating: new Set(),
    media: new Set(),
    publisher: new Set(),
  };
  for (const title of catalog) {
    for (const v of title.regions ?? []) actual.region.add(v);
    for (const v of title.ratings ?? []) actual.rating.add(v);
    for (const v of title.mediaTypes ?? []) actual.media.add(v);
    if (title.publisher) actual.publisher.add(title.publisher);
  }
  state.validValues = actual;

  const ordered = (preferred, set) => [
    ...preferred.filter((v) => set.has(v)),
    ...Array.from(set)
      .filter((v) => !preferred.includes(v))
      .sort((a, b) => a.localeCompare(b, 'id')),
  ];

  state.filterOptions = {
    region: ordered(REGION_VALUES, actual.region),
    rating: ordered(RATING_VALUES, actual.rating),
    media: ordered(MEDIA_VALUES, actual.media),
    publisher: Array.from(actual.publisher).sort((a, b) =>
      a.localeCompare(b, 'id', { sensitivity: 'base' })
    ),
  };
}

function readUrlState() {
  const params = new URLSearchParams(window.location.search);
  return {
    q: params.get('q') ?? '',
    id: (params.get('id') ?? '').trim().toUpperCase(),
    fav: params.get('fav') === '1',
    hasCompare: params.has('compare'),
    compare: (params.get('compare') ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    region: params.getAll('region'),
    rating: params.getAll('rating'),
    media: params.getAll('media'),
    publisher: params.getAll('publisher'),
    sort: params.get('sort') ?? 'relevance',
  };
}

function applyUrlState({ initial = false } = {}) {
  const url = readUrlState();

  state.query = url.q;
  el.searchInput.value = state.query;

  state.filters = {
    region: uniqueStrings(url.region.filter((v) => state.validValues.region.has(v))),
    rating: uniqueStrings(url.rating.filter((v) => state.validValues.rating.has(v))),
    media: uniqueStrings(url.media.filter((v) => state.validValues.media.has(v))),
    publisher: uniqueStrings(url.publisher.filter((v) => state.validValues.publisher.has(v))),
  };
  state.favoritesOnly = url.fav;
  state.sort = SORT_OPTIONS.some((o) => o.value === url.sort) ? url.sort : 'relevance';
  el.sortSelect.value = state.sort;

  const pickCompare = (ids) =>
    uniqueStrings(ids.map((id) => String(id).trim().toUpperCase()).filter((id) => state.byId.has(id))).slice(
      0,
      MAX_COMPARE
    );
  state.compare = url.hasCompare
    ? pickCompare(url.compare)
    : pickCompare(storage.loadCompare());

  state.selectedId = url.id && state.byId.has(url.id) ? url.id : null;
  state.ui.variantIndex = 0;
  state.ui.historyOpen = false;
  state.ui.publisherSearch = '';
  state.activeIndex = -1;

  updateSearchClear();

  if (initial) {
    syncUrl();
    if (url.id && !state.byId.has(url.id)) {
      toast(`Title ID “${url.id}” tidak ditemukan di katalog`, 'info');
    }
  }
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.selectedId) params.set('id', state.selectedId);
  if (state.favoritesOnly) params.set('fav', '1');
  if (state.compare.length) params.set('compare', state.compare.join(','));
  for (const category of FILTER_KEYS) {
    for (const value of state.filters[category] ?? []) params.append(category, value);
  }
  if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort);

  const qs = params.toString();
  const next = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, '', next);
}

function recompute({ resetVisible = true } = {}) {
  if (state.status !== 'ready') {
    state.results = [];
    state.facets = null;
    return;
  }
  state.searchTokens = highlightTokens(state.query);
  const matches = searchTitles(state.catalog, state.query, {
    favoritesOnly: state.favoritesOnly,
    favoritesSet: state.favoritesSet,
  });
  state.facets = facetCounts(matches, state.filters);
  state.results = buildResults(matches, state.filters, state.sort);

  if (resetVisible) {
    state.visibleCount = PAGE_SIZE;
    state.activeIndex = -1;
  } else {
    if (state.activeIndex >= state.results.length) state.activeIndex = -1;
    state.visibleCount = Math.min(
      Math.max(state.visibleCount, PAGE_SIZE),
      Math.max(state.results.length, PAGE_SIZE)
    );
  }
}

// ---------------------------------------------------------------------------
// Detail teknis (lazy load + prefetch)
// ---------------------------------------------------------------------------

let detailsPromise = null;

async function ensureDetails() {
  if (state.details.status === 'ready' || state.details.status === 'loading') return detailsPromise;
  if (detailsPromise) return detailsPromise;

  state.details.status = 'loading';
  state.details.error = null;
  renderDetailPanels();

  detailsPromise = (async () => {
    try {
      const response = await fetch(`${BASE}data/details.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (!json || typeof json.titles !== 'object' || json.titles === null) {
        throw new Error('format details.json tidak dikenali');
      }
      state.details.data = json.titles;
      state.details.status = 'ready';
    } catch (error) {
      console.error('[details] gagal memuat detail:', error);
      state.details.status = 'error';
      state.details.error = error?.message ? String(error.message) : 'Gagal mengambil data detail';
    } finally {
      detailsPromise = null;
      renderDetailPanels();
      renderCompare();
    }
  })();

  return detailsPromise;
}

function retryDetails() {
  if (state.details.status !== 'error') return;
  state.details.status = 'idle';
  state.details.error = null;
  ensureDetails();
}

function prefetchDetails() {
  const run = () => {
    if (state.details.status === 'idle') ensureDetails();
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    window.setTimeout(run, 350);
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function renderHeader() {
  if (state.status === 'ready' && state.meta) {
    el.headerStats.textContent = `${formatNumber(state.meta.total)} Title ID · ${formatNumber(state.meta.withDetail)} berdetail`;
    el.footerStats.textContent = ` · ${formatNumber(state.meta.total)} Title ID unik · ${formatNumber(state.meta.variants)} varian`;
  } else if (state.status === 'error') {
    el.headerStats.textContent = 'Data gagal dimuat';
    el.footerStats.textContent = '';
  } else {
    el.headerStats.textContent = 'Memuat data…';
    el.footerStats.textContent = '';
  }
}

function updateSearchClear() {
  const hasText = state.query.length > 0;
  el.searchClear.classList.toggle('hidden', !hasText);
  el.searchClear.classList.toggle('flex', hasText);
}

function renderFilterPanels() {
  const active = document.activeElement;
  const focusKey =
    active instanceof HTMLElement && active.dataset?.focusKey ? active.dataset.focusKey : null;
  const focusScope = focusKey
    ? active.closest('#filters-desktop, #filters-mobile')
    : null;
  const selection =
    focusKey && active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;

  const common = {
    filters: state.filters,
    facets: state.facets,
    options: state.filterOptions,
    favoritesOnly: state.favoritesOnly,
    publisherSearch: state.ui.publisherSearch,
    withDetail: state.meta?.withDetail ?? 0,
  };

  const changedDesktop = setHtml(el.filtersDesktop, renderFilters({ ...common, idPrefix: 'd' }));
  const changedMobile = setHtml(el.filtersMobile, renderFilters({ ...common, idPrefix: 'm' }));

  if (focusKey && (changedDesktop || changedMobile)) {
    const scope = focusScope ?? document;
    const next = scope.querySelector(`[data-focus-key="${focusKey}"]`);
    if (next instanceof HTMLElement) {
      next.focus({ preventScroll: true });
      if (selection && 'setSelectionRange' in next) {
        try {
          next.setSelectionRange(
            Math.min(selection[0], next.value.length),
            Math.min(selection[1], next.value.length)
          );
        } catch {
          // abaikan — tipe input mungkin tidak mendukung selection
        }
      }
    }
  }
}

function isDefaultView() {
  return (
    state.query.trim() === '' &&
    !state.favoritesOnly &&
    !FILTER_KEYS.some((key) => state.filters[key].length > 0)
  );
}

function renderResultsChrome() {
  const ready = state.status === 'ready';

  if (state.status === 'loading') {
    el.resultsCount.textContent = 'Memuat katalog…';
  } else if (state.status === 'error') {
    el.resultsCount.textContent = 'Katalog gagal dimuat';
  } else {
    const total = state.results.length;
    const visible = Math.min(state.visibleCount, total);
    const noun = isDefaultView() ? 'judul' : 'hasil';
    el.resultsCount.innerHTML = `<strong class="font-semibold text-text">${formatNumber(total)}</strong> ${noun}${
      visible < total ? ` · menampilkan ${formatNumber(visible)} teratas` : ''
    }`;
  }

  el.btnExport.disabled = !ready || state.results.length === 0;
  el.btnExport.title = el.btnExport.disabled
    ? 'Tidak ada hasil untuk diexport'
    : `Export ${formatNumber(state.results.length)} hasil ke CSV`;

  const metaFilterCount = countActiveFilters(state.filters, false);
  el.filterCount.textContent = String(metaFilterCount);
  el.filterCount.classList.toggle('opacity-50', metaFilterCount === 0);
  el.btnOpenFilters.setAttribute(
    'aria-label',
    metaFilterCount ? `Buka filter (${metaFilterCount} aktif)` : 'Buka filter'
  );

  el.btnFavorites.classList.toggle('is-active', state.favoritesOnly);
  el.btnFavorites.setAttribute('aria-pressed', String(state.favoritesOnly));
  el.favoritesCount.textContent = formatNumber(state.favorites.length);

  setHtml(el.activeChips, renderActiveChips(state));
}

function renderResultsBody() {
  setHtml(
    el.resultsBody,
    renderResultsListHtml(state, {
      tokens: state.searchTokens,
      favoritesSet: state.favoritesSet,
      compareSet: new Set(state.compare),
    })
  );
}

function renderDetailPanels() {
  let desktopHtml = '';
  let mobileHtml = '';

  if (state.status === 'ready') {
    const title = state.selectedId ? state.byId.get(state.selectedId) : null;
    if (title) {
      const html = renderDetail(state, title, state.ui.variantIndex);
      desktopHtml = html;
      mobileHtml = html;
    } else {
      desktopHtml = renderDetailPlaceholder(state.meta);
    }
  } else if (state.status === 'error') {
    desktopHtml = '';
  } else {
    desktopHtml = renderDetailPlaceholder(null);
  }

  setHtml(el.detailDesktop, desktopHtml);
  setHtml(el.detailMobile, mobileHtml);

  const hasSelection = state.status === 'ready' && !!state.selectedId;
  el.detailDesktopClose.classList.toggle('hidden', !hasSelection);
  el.detailDesktopClose.classList.toggle('inline-flex', hasSelection);
  el.detailDrawer.classList.toggle('hidden', !hasSelection);
}

function renderHistory() {
  const show =
    state.ui.historyOpen &&
    state.query.trim() === '' &&
    state.history.length > 0 &&
    state.status === 'ready';

  el.historyDropdown.classList.toggle('hidden', !show);
  if (!show) {
    setHtml(el.historyDropdown, '');
    return;
  }

  const items = state.history
    .map(
      (q) => `<button
        type="button"
        role="option"
        aria-selected="false"
        data-action="history-search"
        data-query="${escapeHtml(q)}"
        class="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-text transition hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none"
      >
        ${icon('clock', 'size-4 shrink-0 text-faint')}
        <span class="min-w-0 flex-1 truncate">${escapeHtml(q)}</span>
        ${icon('chevronRight', 'size-3.5 shrink-0 text-faint')}
      </button>`
    )
    .join('');

  setHtml(
    el.historyDropdown,
    `<div class="flex items-center justify-between border-b border-border/70 px-4 py-2">
      <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Pencarian terakhir</span>
      <button type="button" data-action="clear-history" class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted transition hover:bg-surface-3 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/60">
        ${icon('trash', 'size-3')} Hapus
      </button>
    </div>
    <div class="py-1">${items}</div>`
  );
}

function renderCompare() {
  setHtml(el.compareTray, renderCompareTray(state, state.byId));
  setHtml(el.modalRoot, renderCompareModal(state, state.byId));
  updateBodyLock();
}

function updateBodyLock() {
  const locked = state.ui.compareOpen || state.ui.filterDrawerOpen;
  document.body.classList.toggle('overflow-hidden', locked);
}

function updateFiltersApplyLabel() {
  el.filtersApplyBtn.textContent =
    state.status === 'ready' ? `Lihat ${formatNumber(state.results.length)} hasil` : 'Lihat hasil';
}

function renderOverlays() {
  el.filterDrawer.classList.toggle('hidden', !state.ui.filterDrawerOpen);
  updateBodyLock();
  if (state.ui.filterDrawerOpen && !el.filterDrawer.contains(document.activeElement)) {
    el.filterDrawer.querySelector('button[data-action="close-filters"]')?.focus({ preventScroll: true });
  }
}

function renderAll() {
  renderHeader();
  renderResultsChrome();
  renderFilterPanels();
  renderResultsBody();
  renderDetailPanels();
  renderCompare();
  renderOverlays();
  renderHistory();
  updateSearchClear();
  updateFiltersApplyLabel();
  el.sortSelect.value = state.sort;
}

/** Render cepat setelah query/filter berubah. */
function renderResultsAndFilters() {
  renderResultsChrome();
  renderResultsBody();
  renderFilterPanels();
  updateFiltersApplyLabel();
}

// ---------------------------------------------------------------------------
// Aksi pencarian & filter
// ---------------------------------------------------------------------------

function addHistory(query) {
  const q = query.trim();
  if (!q) return;
  state.history = [q, ...state.history.filter((h) => h.toLowerCase() !== q.toLowerCase())].slice(
    0,
    HISTORY_LIMIT
  );
  storage.saveHistory(state.history);
  renderHistory();
}

function clearHistory() {
  state.history = [];
  storage.saveHistory([]);
  state.ui.historyOpen = false;
  renderHistory();
  toast('Riwayat pencarian dihapus', 'info');
}

function runSearchNow() {
  recompute();
  syncUrl();
  renderResultsAndFilters();
  renderHistory();
}

const scheduleSearch = debounce(runSearchNow, 90);

function flushSearch() {
  scheduleSearch.cancel();
  runSearchNow();
}

function applySearch(value, { record = false } = {}) {
  state.query = value;
  el.searchInput.value = value;
  state.ui.historyOpen = false;
  updateSearchClear();
  if (record) addHistory(value);
  flushSearch();
}

function clearSearch({ focus = true } = {}) {
  applySearch('', { record: false });
  if (focus) el.searchInput.focus();
}

function focusSearch() {
  el.searchInput.focus();
  el.searchInput.select();
  if (!state.query.trim() && state.history.length > 0) {
    state.ui.historyOpen = true;
    renderHistory();
  }
}

function selectTitle(id) {
  const title = state.byId.get(id);
  if (!title) return;
  const changed = state.selectedId !== id;

  state.selectedId = id;
  if (changed) state.ui.variantIndex = 0;
  state.ui.historyOpen = false;
  state.activeIndex = -1;
  if (state.query.trim()) addHistory(state.query);

  syncUrl();
  renderResultsBody();
  renderDetailPanels();
  renderHistory();

  if (changed) {
    const desktopScroller = el.detailDesktop?.parentElement;
    if (desktopScroller) desktopScroller.scrollTop = 0;
    el.detailMobile.scrollTop = 0;
  }

  if (title.hasDetail) ensureDetails();
}

function clearSelection() {
  if (!state.selectedId) return;
  state.selectedId = null;
  state.ui.variantIndex = 0;
  syncUrl();
  renderResultsBody();
  renderDetailPanels();
}

function afterFilterChange() {
  recompute();
  syncUrl();
  renderResultsAndFilters();
}

function toggleFilter(category, value) {
  if (!FILTER_KEYS.includes(category)) return;
  const list = state.filters[category];
  const index = list.indexOf(value);
  if (index >= 0) list.splice(index, 1);
  else list.push(value);
  afterFilterChange();
}

function removeFilter(category, value) {
  if (category === 'favorites') {
    if (!state.favoritesOnly) return;
    state.favoritesOnly = false;
    afterFilterChange();
    return;
  }
  if (!FILTER_KEYS.includes(category)) return;
  const list = state.filters[category];
  const index = list.indexOf(value);
  if (index < 0) return;
  list.splice(index, 1);
  afterFilterChange();
}

function resetFilters() {
  state.filters = emptyFilters();
  state.ui.publisherSearch = '';
  afterFilterChange();
}

function resetAll() {
  scheduleSearch.cancel();
  state.query = '';
  el.searchInput.value = '';
  state.filters = emptyFilters();
  state.favoritesOnly = false;
  state.sort = 'relevance';
  state.selectedId = null;
  state.ui.variantIndex = 0;
  state.ui.publisherSearch = '';
  state.ui.compareOpen = false;
  state.ui.filterDrawerOpen = false;
  state.ui.historyOpen = false;

  recompute();
  syncUrl();
  renderAll();
}

function toggleFavoritesOnly() {
  state.favoritesOnly = !state.favoritesOnly;
  recompute();
  syncUrl();
  renderResultsAndFilters();
  renderHistory();
}

// ---------------------------------------------------------------------------
// Favorit & compare
// ---------------------------------------------------------------------------

function toggleFavorite(id) {
  const title = state.byId.get(id);
  if (!title) return;
  const wasFavorite = state.favoritesSet.has(id);

  if (wasFavorite) state.favorites = state.favorites.filter((x) => x !== id);
  else state.favorites = [id, ...state.favorites];

  state.favoritesSet = new Set(state.favorites);
  storage.saveFavorites(state.favorites);
  toast(wasFavorite ? 'Dihapus dari favorit' : 'Ditambahkan ke favorit', wasFavorite ? 'info' : 'success');

  if (state.favoritesOnly) {
    recompute({ resetVisible: false });
    renderFilterPanels();
    updateFiltersApplyLabel();
  }
  renderResultsChrome();
  renderResultsBody();
  renderDetailPanels();
}

function toggleCompare(id) {
  if (!state.byId.has(id)) return;
  const index = state.compare.indexOf(id);
  if (index >= 0) {
    state.compare.splice(index, 1);
  } else {
    if (state.compare.length >= MAX_COMPARE) {
      toast(`Maksimal ${MAX_COMPARE} judul untuk compare`, 'info');
      return;
    }
    state.compare.push(id);
  }
  storage.saveCompare(state.compare);
  syncUrl();
  if (state.ui.compareOpen && state.compare.length < 2) {
    state.ui.compareOpen = false;
  }
  renderResultsBody();
  renderDetailPanels();
  renderCompare();
}

function clearCompare() {
  if (!state.compare.length) return;
  state.compare = [];
  state.ui.compareOpen = false;
  storage.saveCompare(state.compare);
  syncUrl();
  renderResultsBody();
  renderDetailPanels();
  renderCompare();
}

function openCompare() {
  if (state.compare.length < 2) {
    toast('Pilih minimal 2 judul untuk dibandingkan', 'info');
    return;
  }
  state.ui.compareOpen = true;
  renderCompare();
  el.modalRoot.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  if (state.compare.some((id) => state.byId.get(id)?.hasDetail)) ensureDetails();
}

function closeCompare() {
  if (!state.ui.compareOpen) return;
  state.ui.compareOpen = false;
  renderCompare();
  el.compareTray.querySelector('[data-action="compare-open"]')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Drawer filter (mobile/tablet)
// ---------------------------------------------------------------------------

function openFilterDrawer() {
  state.ui.filterDrawerOpen = true;
  renderFilterPanels();
  updateFiltersApplyLabel();
  renderOverlays();
}

function closeFilterDrawer() {
  state.ui.filterDrawerOpen = false;
  renderOverlays();
  el.btnOpenFilters?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Clipboard & export
// ---------------------------------------------------------------------------

async function handleCopy(value, label = 'Teks') {
  const ok = await copyToClipboard(value);
  if (!ok) {
    toast('Gagal menyalin ke clipboard', 'error');
    return;
  }
  const display = value.length > 32 ? `${value.slice(0, 29)}…` : value;
  toast(`${label} disalin: ${display}`);
}

async function shareTitle(id) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('id', id);
  await handleCopy(url.toString(), 'Link');
}

function exportCsv() {
  if (state.status !== 'ready' || state.results.length === 0) {
    toast('Tidak ada hasil untuk diexport', 'info');
    return;
  }
  const header = [
    'Title ID',
    'Nama',
    'Nama Lain',
    'Publisher',
    'Region',
    'Rating',
    'Media Type',
    'Sumber',
    'Punya Detail',
    'Jumlah Varian',
  ];
  const rows = state.results.map((t) => [
    t.id,
    t.name,
    [...(t.alias ?? []), ...(t.aka ?? [])].join(' | '),
    t.publisher ?? '',
    (t.regions ?? []).join(' | '),
    (t.ratings ?? []).join(' | '),
    (t.mediaTypes ?? []).join(' | '),
    t.sources.map((s) => (s === 'db' ? 'Database' : 'Daftar JSON')).join(' + '),
    t.hasDetail ? 'Ya' : 'Tidak',
    t.hasDetail ? t.variantsCount ?? 1 : 0,
  ]);

  const csv = `\uFEFF${toCsv([header, ...rows])}`;
  const stamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(`xbox360-title-ids-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  toast(`${formatNumber(state.results.length)} baris diekspor ke CSV`);
}

// ---------------------------------------------------------------------------
// Navigasi keyboard
// ---------------------------------------------------------------------------

function moveActive(delta) {
  if (state.status !== 'ready' || state.results.length === 0) return;
  const total = state.results.length;
  let index = state.activeIndex;

  if (index < 0 || index >= total) index = delta > 0 ? 0 : total - 1;
  else index = Math.min(total - 1, Math.max(0, index + delta));

  state.activeIndex = index;
  if (index >= state.visibleCount) {
    state.visibleCount = Math.min(total, Math.max(state.visibleCount + PAGE_SIZE, index + 1));
    renderResultsChrome();
  }

  renderResultsBody();

  const id = state.results[index].id;
  const card = el.resultsBody.querySelector(`[data-result-id="${id}"] .result-card`);
  if (card instanceof HTMLElement) {
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }
}

// ---------------------------------------------------------------------------
// Event listener
// ---------------------------------------------------------------------------

document.addEventListener('click', (event) => {
  const rawTarget = event.target instanceof Element ? event.target : null;

  // Tutup dropdown riwayat kalau klik di luar area search.
  if (state.ui.historyOpen && rawTarget && !rawTarget.closest('#search-wrap')) {
    state.ui.historyOpen = false;
    renderHistory();
  }

  const target = rawTarget?.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;
  const id = target.dataset.id ?? '';

  switch (action) {
    case 'example-search':
      applySearch(target.dataset.query ?? '', { record: true });
      break;
    case 'history-search':
      applySearch(target.dataset.query ?? '', { record: true });
      el.searchInput.blur();
      break;
    case 'clear-history':
      clearHistory();
      break;
    case 'clear-search':
      clearSearch();
      break;
    case 'toggle-filter': {
      // Panel filter di-render ulang setelah toggle; kembalikan fokus ke opsi yang sama
      // supaya navigasi keyboard tidak terlempar ke awal halaman.
      const scope = target.closest('#filters-desktop, #filters-mobile');
      const category = target.dataset.category;
      const value = target.dataset.value ?? '';
      toggleFilter(category, value);
      if (scope) {
        const next = Array.from(
          scope.querySelectorAll('[data-action="toggle-filter"]')
        ).find((node) => node.dataset.category === category && node.dataset.value === value);
        if (next instanceof HTMLElement) next.focus({ preventScroll: true });
      }
      break;
    }
    case 'remove-filter':
      removeFilter(target.dataset.category, target.dataset.value ?? '');
      break;
    case 'reset-filters':
      resetFilters();
      break;
    case 'reset-all':
      resetAll();
      break;
    case 'toggle-favorites':
      toggleFavoritesOnly();
      break;
    case 'select-title':
      selectTitle(id);
      if (!isDesktopViewport()) el.searchInput.blur();
      break;
    case 'close-detail':
      clearSelection();
      break;
    case 'select-variant':
      state.ui.variantIndex = Number(target.dataset.index) || 0;
      renderDetailPanels();
      break;
    case 'toggle-favorite':
      toggleFavorite(id);
      break;
    case 'toggle-compare':
      toggleCompare(id);
      break;
    case 'compare-open':
      openCompare();
      break;
    case 'compare-close':
      closeCompare();
      break;
    case 'compare-remove':
      toggleCompare(id);
      break;
    case 'compare-clear':
      clearCompare();
      break;
    case 'load-more':
      state.visibleCount = Math.min(
        state.results.length,
        state.visibleCount + PAGE_SIZE
      );
      renderResultsChrome();
      renderResultsBody();
      break;
    case 'export-csv':
      exportCsv();
      break;
    case 'copy':
      handleCopy(target.dataset.copy ?? '', target.getAttribute('aria-label')?.replace(/^Salin\s+/i, '') || 'Teks');
      break;
    case 'share-title':
      shareTitle(id);
      break;
    case 'open-filters':
      openFilterDrawer();
      break;
    case 'close-filters':
      closeFilterDrawer();
      break;
    case 'retry-catalog':
      init();
      break;
    case 'retry-details':
      retryDetails();
      break;
    default:
      break;
  }
});

// Input pencarian utama
el.searchInput.addEventListener('input', () => {
  state.query = el.searchInput.value;
  // Kalau input dikosongkan (backspace / hapus semua), tampilkan riwayat lagi.
  state.ui.historyOpen =
    state.query.trim() === '' && state.history.length > 0 && state.status === 'ready';
  renderHistory();
  updateSearchClear();
  scheduleSearch();
});

el.searchInput.addEventListener('focus', () => {
  if (!state.query.trim() && state.history.length > 0 && state.status === 'ready') {
    state.ui.historyOpen = true;
    renderHistory();
  }
});

el.searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    flushSearch();
    state.ui.historyOpen = false;
    renderHistory();
    moveActive(event.key === 'ArrowDown' ? 1 : -1);
    return;
  }

  if (event.key === 'Enter') {
    event.preventDefault();
    flushSearch();
    const targetTitle = state.results[state.activeIndex >= 0 ? state.activeIndex : 0];
    if (!targetTitle) return;
    if (state.query.trim()) addHistory(state.query);
    selectTitle(targetTitle.id);
    state.ui.historyOpen = false;
    renderHistory();
    if (!isDesktopViewport()) el.searchInput.blur();
    return;
  }

  if (event.key === 'Escape') {
    if (state.ui.historyOpen) {
      state.ui.historyOpen = false;
      renderHistory();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (state.query) {
      clearSearch();
      event.preventDefault();
      event.stopPropagation();
    }
  }
});

// Input di dalam filter (publisher)
document.addEventListener('input', (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.dataset.filterSearch === 'publisher') {
    state.ui.publisherSearch = target.value;
    renderFilterPanels();
  }
});

el.sortSelect.addEventListener('change', () => {
  const value = el.sortSelect.value;
  state.sort = SORT_OPTIONS.some((o) => o.value === value) ? value : 'relevance';
  recompute();
  syncUrl();
  renderResultsChrome();
  renderResultsBody();
});

document.addEventListener('keydown', (event) => {
  const target = event.target;
  const isTyping =
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable);

  if (event.key === 'Escape') {
    if (state.ui.compareOpen) {
      event.preventDefault();
      closeCompare();
      return;
    }
    if (state.ui.filterDrawerOpen) {
      event.preventDefault();
      closeFilterDrawer();
      return;
    }
    if (state.selectedId) {
      event.preventDefault();
      clearSelection();
      return;
    }
    if (state.ui.historyOpen) {
      state.ui.historyOpen = false;
      renderHistory();
    }
    return;
  }

  // Focus trap sederhana saat modal compare terbuka.
  if (state.ui.compareOpen) {
    if (event.key === 'Tab') {
      const focusables = $$(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        el.modalRoot
      ).filter((node) => node instanceof HTMLElement && node.offsetParent !== null);
      if (focusables.length) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !el.modalRoot.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !el.modalRoot.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    return;
  }

  if (event.key === '/' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
    if (isTyping) return;
    event.preventDefault();
    focusSearch();
    return;
  }

  if (isTyping) return;

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!state.results.length) return;
    event.preventDefault();
    moveActive(event.key === 'ArrowDown' ? 1 : -1);
  }
});

window.addEventListener('resize', () => {
  if (state.ui.filterDrawerOpen && isDesktopViewport()) {
    state.ui.filterDrawerOpen = false;
    renderOverlays();
  }
});

window.addEventListener('popstate', () => {
  if (state.status !== 'ready') return;
  applyUrlState({ initial: false });
  recompute();
  renderAll();
  if (state.selectedId && state.byId.get(state.selectedId)?.hasDetail) ensureDetails();
});

// ---------------------------------------------------------------------------
// Inisialisasi
// ---------------------------------------------------------------------------

let initToken = 0;

async function init() {
  const token = ++initToken;

  scheduleSearch.cancel();
  state.status = 'loading';
  state.error = null;
  state.catalog = [];
  state.byId = new Map();
  state.results = [];
  state.facets = null;
  state.selectedId = null;
  state.query = '';
  state.filters = emptyFilters();
  state.favoritesOnly = false;
  state.sort = 'relevance';
  state.history = [];
  state.details = { status: 'idle', data: null, error: null };
  state.ui.filterDrawerOpen = false;
  state.ui.compareOpen = false;
  state.ui.historyOpen = false;
  state.ui.publisherSearch = '';
  state.ui.variantIndex = 0;
  el.searchInput.value = '';
  el.sortSelect.value = state.sort;

  renderAll();

  try {
    const response = await fetch(`${BASE}data/catalog.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    if (token !== initToken) return;
    if (!json || !Array.isArray(json.titles)) throw new Error('format catalog.json tidak dikenali');

    state.catalog = prepareTitles(json.titles);
    state.meta = json.meta ?? {
      total: json.titles.length,
      withDetail: json.titles.filter((t) => t.hasDetail).length,
      variants: 0,
    };
    state.byId = new Map(state.catalog.map((title) => [title.id, title]));
    buildCatalogFacets(state.catalog);

    state.favorites = uniqueStrings(storage.loadFavorites()).filter((id) => state.byId.has(id));
    state.favoritesSet = new Set(state.favorites);
    state.history = storage.loadHistory();

    state.status = 'ready';
    applyUrlState({ initial: true });
    recompute();
    renderAll();

    if (state.selectedId && state.byId.get(state.selectedId)?.hasDetail) ensureDetails();
    prefetchDetails();
  } catch (error) {
    if (token !== initToken) return;
    console.error('[init] gagal memuat katalog:', error);
    state.status = 'error';
    state.error = error?.message ? String(error.message) : 'Gagal mengambil data';
    renderAll();
  }
}

init();
