// Helper umum — tanpa dependency.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalisasi untuk pencarian: huruf kecil, tanpa diakritik, tanpa apostrof,
 * tanda baca lain jadi spasi. "Cabela's" -> "cabelas", "Halo 2" -> "halo 2".
 */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2019'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Pecah query mentah jadi token untuk highlight (tanpa normalisasi). */
export function highlightTokens(query) {
  return String(query ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Bungkus bagian teks yang cocok dengan <mark>, tetap HTML-safe. */
export function highlight(text, tokens) {
  const source = String(text ?? '');
  const parts = Array.from(new Set((tokens ?? []).map((t) => t.trim()).filter(Boolean))).sort(
    (a, b) => b.length - a.length
  );
  if (!parts.length) return escapeHtml(source);

  const pattern = new RegExp(parts.map(escapeRegExp).join('|'), 'gi');
  let out = '';
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    const start = match.index ?? 0;
    out += escapeHtml(source.slice(last, start));
    out += `<mark>${escapeHtml(match[0])}</mark>`;
    last = start + match[0].length;
  }
  out += escapeHtml(source.slice(last));
  return out;
}

export function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(Number(value) || 0);
}

export function debounce(fn, wait = 100) {
  let timer = null;
  const debounced = (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, wait);
  };
  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return debounced;
}

export async function copyToClipboard(text) {
  const value = String(text ?? '');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // lanjut ke fallback di bawah
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** rows: array of array; semua sel di-escape sesuai aturan CSV. */
export function toCsv(rows) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? '');
          return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(',')
    )
    .join('\r\n');
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
