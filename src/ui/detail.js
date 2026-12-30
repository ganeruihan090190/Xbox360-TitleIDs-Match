import { escapeHtml, formatNumber } from '../lib/utils.js';
import { MAX_COMPARE } from '../lib/search.js';
import { icon } from './icons.js';

function copyButton(value, label, size = 'size-3.5') {
  return `<button
    type="button"
    data-action="copy"
    data-copy="${escapeHtml(value)}"
    class="copy-btn"
    aria-label="Salin ${escapeHtml(label)}"
    title="Salin ${escapeHtml(label)}"
  >${icon('copy', size)}</button>`;
}

function fieldShell(label, innerHtml, { full = false, copy = null } = {}) {
  return `<div class="detail-field ${full ? 'col-span-2' : ''}">
    <dt class="detail-label">${escapeHtml(label)}</dt>
    <dd class="mt-1 flex items-start justify-between gap-1.5 text-xs text-text">
      <div class="min-w-0 flex-1">${innerHtml}</div>
      ${copy !== null ? copyButton(copy, label, 'size-3') : ''}
    </dd>
  </div>`;
}

function plainField(label, value, { full = false, mono = false, copy = true, join = ', ', copyJoin = ', ' } = {}) {
  const isArray = Array.isArray(value);
  const text = isArray ? value.filter(Boolean).join(join) : value;
  if (text === null || text === undefined || text === '') return '';
  const copyValue = isArray ? value.filter(Boolean).join(copyJoin) : String(text);
  return fieldShell(
    label,
    `<span class="${mono ? 'break-all font-mono text-[11px] leading-relaxed' : 'break-words'} ${join === '\n' ? 'whitespace-pre-line' : ''}">${escapeHtml(String(text))}</span>`,
    { full, copy: copy ? copyValue : null }
  );
}

function chipsField(label, items, { full = false } = {}) {
  const arr = (Array.isArray(items) ? items : [items]).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (!arr.length) return '';
  const inner = `<span class="flex flex-wrap gap-1">${arr.map((x) => `<span class="mini-chip">${escapeHtml(x)}</span>`).join('')}</span>`;
  return fieldShell(label, inner, { full, copy: arr.join(', ') });
}

function formatCoverRatings(list, separator = '\n') {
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

function md5Row(label, value) {
  if (!value) return '';
  return `<div class="flex items-start justify-between gap-2">
    <div class="min-w-0">
      <div class="detail-label">${escapeHtml(label)}</div>
      <div class="mt-0.5 break-all font-mono text-[11px] leading-relaxed text-text">${escapeHtml(value)}</div>
    </div>
    ${copyButton(value, label)}
  </div>`;
}

function sourceLabel(sources = []) {
  return sources
    .map((s) => (s === 'db' ? 'Database' : 'Daftar JSON'))
    .join(' + ');
}

/** Placeholder panel detail saat belum ada judul yang dipilih. */
export function renderDetailPlaceholder(meta) {
  return `<div class="rounded-2xl border border-dashed border-border bg-surface/40 p-6 text-center">
    <span class="mx-auto flex size-12 items-center justify-center rounded-2xl border border-border bg-bg/50 text-lime/80" aria-hidden="true">
      ${icon('gamepad', 'size-5')}
    </span>
    <h3 class="mt-3 text-sm font-semibold text-text">Pilih judul untuk melihat detail</h3>
    <p class="mt-1.5 text-xs leading-relaxed text-muted">
      Klik salah satu hasil untuk melihat publisher, region, rating, varian, UPC, dan checksum MD5.
    </p>
    ${
      meta
        ? `<dl class="mt-5 grid grid-cols-2 gap-2 text-left">
            <div class="rounded-xl border border-border/70 bg-bg/40 p-3">
              <dt class="detail-label">Title ID terdaftar</dt>
              <dd class="mt-1 font-mono text-lg font-semibold text-text">${formatNumber(meta.total)}</dd>
            </div>
            <div class="rounded-xl border border-border/70 bg-bg/40 p-3">
              <dt class="detail-label">Punya detail teknis</dt>
              <dd class="mt-1 font-mono text-lg font-semibold text-lime">${formatNumber(meta.withDetail)}</dd>
            </div>
            <div class="col-span-2 rounded-xl border border-border/70 bg-bg/40 p-3">
              <dt class="detail-label">Varian database</dt>
              <dd class="mt-1 font-mono text-sm font-semibold text-text">${formatNumber(meta.variants)}
                <span class="font-sans text-[11px] font-normal text-muted">baris untuk ${formatNumber(meta.withDetail)} Title ID</span>
              </dd>
            </div>
          </dl>`
        : ''
    }
  </div>`;
}

function renderTechBlock(state, title, variantIndex) {
  const details = state.details;

  if (details.status === 'error') {
    return `<section class="p-4" aria-label="Detail teknis">
      <div class="rounded-xl border border-danger/25 bg-danger/[0.06] p-3.5">
        <div class="flex items-center gap-2 text-xs font-semibold text-danger">${icon('alert', 'size-4')} Gagal memuat detail teknis</div>
        <p class="mt-1.5 text-xs leading-relaxed text-muted">${escapeHtml(details.error ?? 'Terjadi kesalahan saat mengambil data detail.')}</p>
        <button type="button" data-action="retry-details" class="btn btn-ghost mt-3">${icon('arrowUpDown', 'size-3.5')} Coba lagi</button>
      </div>
    </section>`;
  }

  if (details.status !== 'ready' || !details.data) {
    const boxes = Array.from({ length: 4 })
      .map(() => '<div class="h-14 animate-pulse rounded-lg border border-border/60 bg-surface-2"></div>')
      .join('');
    return `<section class="p-4" aria-label="Detail teknis">
      <div class="h-3 w-28 animate-pulse rounded bg-surface-3" aria-hidden="true"></div>
      <div class="mt-3 grid grid-cols-2 gap-2" aria-hidden="true">${boxes}</div>
      <p class="mt-3 flex items-center gap-2 text-xs text-muted" role="status">
        <span class="size-3.5 animate-spin rounded-full border-2 border-border-strong border-t-lime" aria-hidden="true"></span>
        Memuat detail teknis…
      </p>
    </section>`;
  }

  const detail = details.data[title.id];
  const variants = detail?.variants ?? [];
  if (!variants.length) {
    return `<section class="p-4">
      <div class="rounded-xl border border-border/70 bg-bg/40 p-3.5 text-xs leading-relaxed text-muted">
        Data detail untuk Title ID ini tidak ditemukan di database.
      </div>
    </section>`;
  }

  const idx = Math.min(Math.max(Number(variantIndex) || 0, 0), variants.length - 1);
  const v = variants[idx];

  const tabs =
    variants.length > 1
      ? `<div class="no-scrollbar -mx-1 mt-2 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Pilih varian">
          ${variants
            .map(
              (variant, i) => `<button
                type="button"
                role="tab"
                id="variant-tab-${i}"
                aria-selected="${i === idx}"
                aria-controls="variant-panel"
                data-action="select-variant"
                data-index="${i}"
                title="${escapeHtml(variant.filename ?? variant.regionRaw ?? `Varian ${i + 1}`)}"
                class="variant-tab ${i === idx ? 'is-active' : ''}"
              >Varian ${i + 1}</button>`
            )
            .join('')}
        </div>`
      : '';

  const fields = [
    plainField('Filename', v.filename, { full: true, copy: true }),
    v.fullName && v.fullName !== title.name ? plainField('Full Name', v.fullName, { full: true }) : '',
    v.titleName && v.titleName !== title.name && v.titleName !== v.fullName
      ? plainField('Title Name', v.titleName)
      : '',
    plainField('Serial', v.serial, { mono: true }),
    plainField('XMID', v.xmid, { mono: true }),
    plainField('Region', v.regionRaw, { full: true }),
    plainField('Rating', v.ratingRaw),
    plainField('Media Type', v.mediaRaw, { full: true, mono: true }),
    plainField('Version', v.version, { mono: true }),
    plainField('XDK Version', v.xdk, { mono: true }),
    chipsField('Cover Stats', v.coverStats, { full: true }),
    v.coverRatings?.length
      ? plainField('Cover Rating', formatCoverRatings(v.coverRatings, '\n'), {
          full: true,
          copyJoin: '; ',
        })
      : '',
    v.upc?.length
      ? plainField('UPC', v.upc, { full: true, mono: true, join: '\n', copyJoin: ', ' })
      : '',
    plainField('Cert Timestamp', v.certTimestamp, { full: true }),
    plainField('Entry Point', v.entryPoint, { full: true }),
    plainField('Init Flags', v.initFlags, { full: true }),
  ]
    .filter(Boolean)
    .join('');

  const featuresText = v.features
    ? typeof v.features === 'string'
      ? v.features
      : JSON.stringify(v.features, null, 2)
    : '';
  const featuresBlock = featuresText
    ? `<details class="mt-3 rounded-lg border border-border/70 bg-bg/40">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-muted transition hover:text-text [&::-webkit-details-marker]:hidden">
          <span class="flex items-center gap-1.5">${icon('database', 'size-3.5')} Struktur features (raw)</span>
          ${icon('chevronDown', 'size-3.5')}
        </summary>
        <pre class="max-h-48 overflow-auto whitespace-pre-wrap break-all border-t border-border/60 p-3 font-mono text-[10px] leading-relaxed text-muted">${escapeHtml(featuresText)}</pre>
      </details>`
    : '';

  const md5Block =
    v.redumpMd5 || v.xbeMd5
      ? `<div class="mt-3 space-y-2.5 rounded-xl border border-border/70 bg-bg/40 p-3">
          ${md5Row('Redump MD5', v.redumpMd5)}
          ${v.redumpMd5 && v.xbeMd5 ? '<div class="h-px bg-border/60"></div>' : ''}
          ${md5Row('XBE MD5', v.xbeMd5)}
        </div>`
      : '';

  return `<section class="p-4" aria-label="Detail teknis">
    <div class="flex items-center justify-between gap-2">
      <h3 class="detail-section-title">${variants.length > 1 ? `Detail teknis · Varian ${idx + 1} dari ${variants.length}` : 'Detail teknis'}</h3>
    </div>
    ${tabs}
    <div id="variant-panel" role="tabpanel" ${variants.length > 1 ? `aria-labelledby="variant-tab-${idx}"` : ''} class="mt-3">
      <dl class="grid grid-cols-2 gap-2">${fields}</dl>
      ${md5Block}
      ${featuresBlock}
    </div>
  </section>`;
}

/**
 * Isi panel detail untuk judul terpilih (dipakai di panel desktop & drawer mobile).
 * @param {object} state
 * @param {object} title
 * @param {number} variantIndex
 */
export function renderDetail(state, title, variantIndex = 0) {
  const favorite = state.favoritesSet.has(title.id);
  const inCompare = state.compare.includes(title.id);
  const compareDisabled = !inCompare && state.compare.length >= MAX_COMPARE;
  const altNames = [...(title.alias ?? []), ...(title.aka ?? [])];

  const header = `<header class="border-b border-border/70 p-4">
    <div class="flex flex-wrap items-center gap-1.5">
      ${title.sources.includes('db') ? '<span class="badge badge-lime">Database</span>' : ''}
      ${title.sources.includes('json') ? '<span class="badge">Daftar JSON</span>' : ''}
      ${!title.hasDetail ? '<span class="badge badge-amber">Tanpa detail teknis</span>' : ''}
    </div>

    <h2 class="mt-3 text-lg font-semibold leading-snug text-text">${escapeHtml(title.name)}</h2>
    ${
      altNames.length
        ? `<p class="mt-1.5 text-xs leading-relaxed text-muted"><span class="text-faint">Juga dikenal:</span> ${altNames.map(escapeHtml).join(' · ')}</p>`
        : ''
    }

    <div class="mt-3 flex items-center justify-between gap-2 rounded-xl border border-lime/20 bg-lime/[0.06] px-3 py-2.5">
      <div class="min-w-0">
        <div class="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">Title ID</div>
        <div class="font-mono text-xl font-semibold tracking-wide text-lime">${escapeHtml(title.id)}</div>
      </div>
      <button type="button" data-action="copy" data-copy="${escapeHtml(title.id)}" class="btn btn-ghost !px-2.5 !py-1.5" aria-label="Salin Title ID ${escapeHtml(title.id)}">
        ${icon('copy', 'size-3.5')} Copy
      </button>
    </div>

    <div class="mt-2.5 grid grid-cols-3 gap-1.5">
      <button
        type="button"
        data-action="toggle-favorite"
        data-id="${escapeHtml(title.id)}"
        aria-pressed="${favorite}"
        class="detail-action ${favorite ? 'is-favorite' : ''}"
        title="${favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}"
      >${icon(favorite ? 'starFill' : 'star', 'size-3.5')} Favorit</button>
      <button
        type="button"
        data-action="toggle-compare"
        data-id="${escapeHtml(title.id)}"
        aria-pressed="${inCompare}"
        ${compareDisabled ? 'disabled' : ''}
        class="detail-action ${inCompare ? 'is-compare' : ''}"
        title="${inCompare ? 'Hapus dari compare' : compareDisabled ? `Maksimal ${MAX_COMPARE} judul untuk compare` : 'Tambah ke compare'}"
      >${icon('compare', 'size-3.5')} Compare</button>
      <button
        type="button"
        data-action="share-title"
        data-id="${escapeHtml(title.id)}"
        class="detail-action"
        title="Salin link untuk judul ini"
      >${icon('link', 'size-3.5')} Bagikan</button>
    </div>
  </header>`;

  const summary = `<section class="border-b border-border/70 p-4" aria-label="Metadata">
    <h3 class="detail-section-title">Metadata</h3>
    <dl class="mt-2.5 grid grid-cols-2 gap-2">
      ${title.publisher ? fieldShell('Publisher', `<span class="break-words">${escapeHtml(title.publisher)}</span>`, { full: true }) : ''}
      ${title.regions?.length ? chipsField('Region', title.regions, { full: true }) : ''}
      ${title.ratings?.length ? chipsField('Rating', title.ratings) : ''}
      ${fieldShell('Varian', `<span class="font-mono text-[11px]">${formatNumber(title.hasDetail ? title.variantsCount ?? 1 : 0)}</span>`)}
      ${title.mediaTypes?.length ? chipsField('Media Type', title.mediaTypes, { full: true }) : ''}
      ${fieldShell('Sumber', `<span class="text-[11px]">${escapeHtml(sourceLabel(title.sources))}</span>`, { full: true })}
    </dl>
  </section>`;

  const tech = title.hasDetail
    ? renderTechBlock(state, title, variantIndex)
    : `<section class="p-4" aria-label="Detail teknis">
        <div class="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-3.5">
          <div class="flex items-center gap-2 text-xs font-semibold text-amber-300">${icon('info', 'size-4')} Detail teknis belum tersedia</div>
          <p class="mt-1.5 text-xs leading-relaxed text-muted">
            Title ID ini hanya ada di daftar ID (JSON). Publisher, region, rating, media, dan data teknis lain belum tercatat di database untuk ID ini.
          </p>
        </div>
      </section>`;

  return `<article class="overflow-hidden rounded-2xl border border-border bg-surface/70 shadow-[0_18px_50px_-30px_rgba(0,0,0,0.9)]">
    ${header}
    ${summary}
    ${tech}
  </article>`;
}
