// Akses localStorage yang aman (tidak error kalau storage diblokir / dirusak).

const PREFIX = 'x360:';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // storage penuh / diblokir — abaikan, fitur tetap jalan di memori
  }
}

function stringArray(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

export const storage = {
  loadFavorites: () => stringArray(read('favorites', [])),
  saveFavorites: (ids) => write('favorites', stringArray(ids)),
  loadHistory: () => stringArray(read('history', [])).slice(0, 8),
  saveHistory: (queries) => write('history', stringArray(queries).slice(0, 8)),
  loadCompare: () => stringArray(read('compare', [])),
  saveCompare: (ids) => write('compare', stringArray(ids)),
};
