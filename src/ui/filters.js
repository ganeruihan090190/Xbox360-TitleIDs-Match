import { escapeHtml, formatNumber, normalizeText } from '../lib/utils.js';
import { countActiveFilters } from '../lib/search.js';
import { icon } from './icons.js';

const CATEGORY_LABELS = {
  region: 'Region',
  rating: 'Rating',
  media: 'Media Type',
  publisher: 'Publisher',
};

function optionRow({ category, value, count, selected }) {
  const disabled = count === 0 && !selected;
  const safeValue = escapeHtml(value);
  return `<button
    type="button"
    role="checkbox"
    aria-checked="${selected}"
    ${disabled ? 'disabled' : ''}
    data-action="toggle-filter"
    data-category="${category}"
    data-value="${safeValue}"
    title="${safeValue}"
    class="filter-row ${selected ? 'is-selected' : ''}"
  >
    <span class="filter-box ${selected ? 'is-selected' : ''}">${selected ? icon('check', 'size-3') : ''}</span>
    <span class="min-w-0 flex-1 truncate text-left">${escapeHtml(value)}</span>
    <span class="shrink-0 font-mono text-[11px] tabular-nums ${selected ? 'text-lime/80' : 'text-faint'}">${formatNumber(count)}</span>
  </button>`;
}

function optionSection({ category, values, counts, selectedValues, idPrefix }) {
  const selectedSet = new Set(selectedValues);
  const rows = values
    .map((value) =>
      optionRow({
        category,
        value,
        count: counts.get(value) ?? 0,
        selected: selectedSet.has(value),
      })
    )
    .join('');

  return `<section class="filter-group" aria-labelledby="${idPrefix}-f-${category}">
    <h3 id="${idPrefix}-f-${category}" class="filter-heading">${CATEGORY_LABELS[category]}</h3>
    <div class="space-y-0.5" role="group" aria-labelledby="${idPrefix}-f-${category}">${rows}</div>
  </section>`;
}

/**
 * @param {object} params
 * @param {object} params.filters        state.filters
 * @param {object} params.facets         hasil facetCounts(): { region: Map, ... }
 * @param {object} params.options        { region: string[], rating: string[], media: string[], publisher: string[] }
 * @param {boolean} params.favoritesOnly
 * @param {string} params.publisherSearch
 * @param {number} params.withDetail     jumlah ID yang punya detail DB (untuk catatan)
 * @param {string} params.idPrefix       'd' atau 'm' supaya id unik di dua container
 */
export function renderFilters({
  filters,
  facets,
  options,
  favoritesOnly,
  publisherSearch,
  withDetail,
  idPrefix = 'd',
}) {
  const activeCount = countActiveFilters(filters, false);
  const counts = facets ?? {
    region: new Map(),
    rating: new Map(),
    media: new Map(),
    publisher: new Map(),
  };

  const publisherQuery = normalizeText(publisherSearch);
  const selectedPublishers = new Set(filters.publisher);
  let publisherList = options.publisher.filter((name) => {
    if (selectedPublishers.has(name)) return true;
    if (!publisherQuery) return true;
    return normalizeText(name).includes(publisherQuery);
  });
  const hiddenBySearch = options.publisher.length - publisherList.length;

  const publisherRows = publisherList.length
    ? publisherList
        .map((name) =>
          optionRow({
            category: 'publisher',
            value: name,
            count: counts.publisher.get(name) ?? 0,
            selected: selectedPublishers.has(name),
          })
        )
        .join('')
    : '<p class="px-1.5 py-2 text-xs text-faint">Publisher tidak ditemukan.</p>';

  return `
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Filter</h2>
      <button
        type="button"
        data-action="reset-filters"
        ${activeCount === 0 ? 'disabled' : ''}
        class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-lime transition hover:bg-lime/10 disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent"
      >
        ${icon('trash', 'size-3.5')} Reset${activeCount ? ` (${activeCount})` : ''}
      </button>
    </div>

    <div class="mt-3 space-y-4">
      ${optionSection({
        category: 'region',
        values: options.region,
        counts: counts.region,
        selectedValues: filters.region,
        idPrefix,
      })}
      ${optionSection({
        category: 'rating',
        values: options.rating,
        counts: counts.rating,
        selectedValues: filters.rating,
        idPrefix,
      })}
      ${optionSection({
        category: 'media',
        values: options.media,
        counts: counts.media,
        selectedValues: filters.media,
        idPrefix,
      })}

      <section class="filter-group" aria-labelledby="${idPrefix}-f-publisher">
        <h3 id="${idPrefix}-f-publisher" class="filter-heading">${CATEGORY_LABELS.publisher}</h3>
        <div class="relative mb-1.5">
          <span class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint">${icon('search', 'size-3.5')}</span>
          <input
            type="text"
            role="searchbox"
            data-filter-search="publisher"
            data-focus-key="publisher-search"
            value="${escapeHtml(publisherSearch)}"
            placeholder="Cari publisher…"
            aria-label="Cari publisher"
            autocomplete="off"
            spellcheck="false"
            class="h-8 w-full rounded-lg border border-border bg-bg/60 pl-8 pr-2.5 text-xs text-text placeholder:text-faint focus:border-lime/50 focus:outline-none focus:ring-2 focus:ring-lime/20"
          />
        </div>
        <div class="max-h-60 space-y-0.5 overflow-y-auto pr-1" role="group" aria-labelledby="${idPrefix}-f-publisher">
          ${publisherRows}
        </div>
        ${
          hiddenBySearch > 0 && publisherQuery
            ? `<p class="mt-1 px-1 text-[11px] text-faint">${formatNumber(hiddenBySearch)} publisher lain disembunyikan oleh pencarian.</p>`
            : ''
        }
      </section>
    </div>

    <p class="mt-4 rounded-lg border border-border/70 bg-bg/40 p-2.5 text-[11px] leading-relaxed text-faint">
      Filter publisher, region, rating, dan media hanya tersedia untuk
      <span class="text-muted">${formatNumber(withDetail)}</span> Title ID yang punya data database.
    </p>
  `;
}
