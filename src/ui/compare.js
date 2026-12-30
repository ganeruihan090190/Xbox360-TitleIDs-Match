import { escapeHtml, formatNumber } from '../lib/utils.js';
import { MAX_COMPARE } from '../lib/search.js';
import { icon } from './icons.js';

function sourceLabel(sources = []) {
  return sources.map((s) => (s === 'db' ? 'Database' : 'Daftar JSON')).join(' + ');
}

function formatCoverRatings(list, separator = '; ') {
  if (!Array.isArray(list) || !list.length) return '';
  return list
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return String(entry ?? '');
      const descriptors = entry.descriptors?.length ? ` [${entry.descriptors.join(', ')}]` : '';
      return `${entry.system ?? ''} ${entry.code ?? ''}${descriptors}`.trim();
    })
    .filter(Boolean)
    .join(separator);
}

const TECH_ROWS = [
  ['Serial', (v) => v.serial],
  ['XMID', (v) => v.xmid],
  ['Filename', (v) => v.filename],
  ['Version', (v) => v.version],
  ['XDK Version', (v) => v.xdk],
  ['Region (raw)', (v) => v.regionRaw],
  ['Rating (raw)', (v) => v.ratingRaw],
  ['Media (raw)', (v) => v.mediaRaw],
  ['Cover Stats', (v) => v.coverStats],
  ['Cover Rating', (v) => formatCoverRatings(v.coverRatings)],
  ['UPC', (v) => v.upc],
  ['Cert Timestamp', (v) => v.certTimestamp],
  ['Entry Point', (v) => v.entryPoint],
  ['Init Flags', (v) => v.initFlags],
  ['Redump MD5', (v) => v.redumpMd5],
  ['XBE MD5', (v) => v.xbeMd5],
];

/** Ambil nilai unik sebuah field teknis dari semua varian milik satu judul. */
function techValues(detail, getter) {
  if (!detail?.variants?.length) return [];
  const values = detail.variants
    .flatMap((variant) => {
      const raw = getter(variant);
      return Array.isArray(raw) ? raw : [raw];
    })
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);
  return Array.from(new Set(values));
}

function normalizeValues(value) {
  if (Array.isArray(value)) return value.map(String).filter((v) => v.trim() !== '');
  const text = String(value ?? '').trim();
  return text ? [text] : [];
}

function buildRows(titles, detailsData) {
  const rows = [
    { label: 'Title ID', values: titles.map((t) => t.id), mono: true },
    { label: 'Nama', values: titles.map((t) => t.name) },
    {
      label: 'Nama lain',
      values: titles.map((t) => [...(t.alias ?? []), ...(t.aka ?? [])].join(' · ')),
    },
    { label: 'Publisher', values: titles.map((t) => t.publisher ?? '') },
    { label: 'Region', values: titles.map((t) => (t.regions ?? []).join(' + ')) },
    { label: 'Rating', values: titles.map((t) => (t.ratings ?? []).join(' · ')) },
    { label: 'Media Type', values: titles.map((t) => (t.mediaTypes ?? []).join(' · ')) },
    { label: 'Sumber', values: titles.map((t) => sourceLabel(t.sources)) },
    {
      label: 'Jumlah varian',
      values: titles.map((t) => String(t.hasDetail ? t.variantsCount ?? 1 : 0)),
    },
  ];

  if (detailsData) {
    for (const [label, getter] of TECH_ROWS) {
      rows.push({
        label,
        values: titles.map((t) => techValues(detailsData[t.id], getter)),
        mono: /MD5|Serial|XMID|Version/i.test(label),
        tech: true,
      });
    }
  }

  return rows;
}

export function renderCompareTray(state, byId) {
  const ids = state.compare;
  if (!ids.length) return '';

  const chips = ids
    .map((id) => {
      const title = byId.get(id);
      if (!title) return '';
      return `<span class="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-bg/60 py-1 pl-2 pr-1 text-xs">
        <span class="font-mono text-[11px] font-semibold text-lime">${escapeHtml(id)}</span>
        <span class="max-w-[9rem] truncate text-muted sm:max-w-[11rem]">${escapeHtml(title.name)}</span>
        <button
          type="button"
          data-action="compare-remove"
          data-id="${escapeHtml(id)}"
          class="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-faint transition hover:bg-surface-3 hover:text-text"
          aria-label="Hapus ${escapeHtml(title.name)} dari perbandingan"
          title="Hapus dari compare"
        >${icon('x', 'size-3')}</button>
      </span>`;
    })
    .join('');

  return `<div class="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:px-4 sm:pb-4">
    <div class="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-2.5 rounded-2xl border border-border-strong bg-surface-2/95 p-3 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:flex-row sm:items-center">
      <div class="flex items-center gap-2 text-xs">
        <span class="flex size-7 items-center justify-center rounded-lg bg-lime/10 text-lime">${icon('compare', 'size-4')}</span>
        <span class="font-semibold text-text">Compare</span>
        <span class="font-mono text-[11px] text-muted">${ids.length}/${MAX_COMPARE}</span>
      </div>
      <div class="flex min-w-0 flex-1 flex-wrap gap-1.5">${chips}</div>
      <div class="flex items-center justify-end gap-1.5">
        <button type="button" data-action="compare-clear" class="btn btn-ghost">Bersihkan</button>
        <button type="button" data-action="compare-open" class="btn btn-primary" ${ids.length < 2 ? 'disabled title="Pilih minimal 2 judul"' : ''}>
          ${icon('compare', 'size-3.5')} Bandingkan
        </button>
      </div>
    </div>
  </div>`;
}

export function renderCompareModal(state, byId) {
  if (!state.ui.compareOpen) return '';
  const titles = state.compare.map((id) => byId.get(id)).filter(Boolean);
  if (titles.length < 2) return '';

  const detailsData = state.details.status === 'ready' ? state.details.data : null;
  const rows = buildRows(titles, detailsData);

  const headCells = titles
    .map(
      (t) => `<th scope="col" class="min-w-[180px] border-b border-border bg-surface-2 p-3 align-top">
        <div class="font-mono text-xs font-semibold tracking-wide text-lime">${escapeHtml(t.id)}</div>
        <div class="mt-1 text-sm font-semibold leading-snug text-text">${escapeHtml(t.name)}</div>
      </th>`
    )
    .join('');

  const bodyRows = rows
    .map((row) => {
      const normalized = row.values.map((v) => normalizeValues(v).join(' | ').toLowerCase());
      const differs = new Set(normalized).size > 1;
      const cells = row.values
        .map((value) => {
          const lines = normalizeValues(value);
          const inner = lines.length
            ? lines
                .map(
                  (line) =>
                    `<div class="${row.mono ? 'break-all font-mono text-[11px] leading-relaxed' : 'break-words leading-relaxed'}">${escapeHtml(line)}</div>`
                )
                .join('')
            : '<span class="text-faint">—</span>';
          return `<td class="border-b border-border/60 p-3 align-top text-text">${inner}</td>`;
        })
        .join('');

      return `<tr class="${differs ? 'is-diff' : ''} ${row.tech ? 'compare-tech' : ''}">
        <th scope="row" class="sticky left-0 z-10 w-36 min-w-[8.5rem] border-b border-border/60 bg-surface p-3 align-top text-[11px] font-medium text-muted">
          <span class="flex items-center gap-1.5">
            ${differs ? '<span class="diff-dot" aria-label="Berbeda" title="Berbeda antar judul"></span>' : ''}
            <span>${escapeHtml(row.label)}</span>
          </span>
        </th>
        ${cells}
      </tr>`;
    })
    .join('');

  const techNote = detailsData
    ? ''
    : `<p class="border-t border-border/60 px-5 py-2.5 text-[11px] text-muted">Detail teknis (varian, UPC, MD5) belum termuat — baru menampilkan metadata ringkas.</p>`;

  return `<div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="compare-title">
    <div class="absolute inset-0 bg-black/75 backdrop-blur-sm" data-action="compare-close" aria-hidden="true"></div>
    <div class="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-border-strong bg-surface shadow-2xl sm:rounded-2xl">
      <header class="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 id="compare-title" class="text-base font-semibold text-text">Perbandingan judul</h2>
          <p class="mt-0.5 text-xs text-muted">
            ${titles.length} judul ·
            <span class="inline-flex items-center gap-1"><span class="diff-dot"></span> baris berbeda di-highlight</span>
          </p>
        </div>
        <button type="button" data-action="compare-close" class="icon-btn" aria-label="Tutup perbandingan" data-autofocus>${icon('x', 'size-5')}</button>
      </header>
      <div class="overflow-auto overscroll-contain">
        <table class="compare-table w-full border-collapse text-left text-xs">
          <thead class="sticky top-0 z-20">
            <tr>
              <th scope="col" class="sticky left-0 top-0 z-30 w-36 min-w-[8.5rem] border-b border-border bg-surface-2 p-3 text-[11px] font-medium text-muted">Field</th>
              ${headCells}
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
      ${techNote}
      <footer class="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[11px] text-faint">
        <span>Data teknis diambil dari semua varian yang tersedia di database.</span>
        <button type="button" data-action="compare-close" class="btn btn-ghost">Tutup</button>
      </footer>
    </div>
  </div>`;
}

export function compareCountLabel(state) {
  return `${formatNumber(state.compare.length)}/${MAX_COMPARE}`;
}
