import { escapeHtml } from '../lib/utils.js';
import { icon } from './icons.js';

/**
 * Tampilkan toast singkat di atas layar.
 * @param {string} message
 * @param {'success'|'info'|'error'} type
 */
export function toast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const el = document.createElement('div');
  const tone =
    type === 'error' ? 'text-danger' : type === 'info' ? 'text-sky-300' : 'text-lime';
  const iconName = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check';

  el.className = 'toast pointer-events-auto';
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="${tone} shrink-0">${icon(iconName, 'size-4')}</span><span class="min-w-0 break-words">${escapeHtml(message)}</span>`;
  root.appendChild(el);

  requestAnimationFrame(() => el.classList.add('is-visible'));
  setTimeout(() => {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 220);
  }, 2400);
}
