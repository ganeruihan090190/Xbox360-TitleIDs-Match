#!/usr/bin/env node
/**
 * build-data.mjs
 * Menggabungkan json/Title-IDs.json + MobCatsOGXboxTitleIDs.db menjadi:
 *   public/data/catalog.json  (ringkas: semua Title ID unik untuk search & filter)
 *   public/data/details.json  (detail varian dari database, di-key per Title ID)
 *
 * Jalankan: npm run build:data
 * Hanya butuh Node 22.5+ (node:sqlite), tanpa dependency tambahan.
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_SRC = path.join(ROOT, 'json', 'Title-IDs.json');
const DB_SRC = path.join(ROOT, 'MobCatsOGXboxTitleIDs.db');
const OUT_DIR = path.join(ROOT, 'public', 'data');

// Baseline data saat script ini dibuat. Kalau sumber data memang berubah,
// update angka ini sekaligus supaya build tetap jadi rem pengaman.
const EXPECTED = { total: 5639, withDetail: 1162, variants: 2179, jsonOnly: 4477, dbOnly: 506 };

const ID_RE = /^[0-9A-F]{8}$/;
const REGION_ORDER = ['USA / Canada', 'Japan', 'PAL'];

// ---------- helpers ----------

function clean(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function parseJsonField(value) {
  const s = clean(value);
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return s; // biarkan string apa adanya kalau bukan JSON valid
  }
}

function uniqueStrings(list) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const s = clean(raw);
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function parseRegion(raw) {
  const s = clean(raw);
  if (!s) return { regionRaw: null, regionLabel: null, regions: [] };
  const m = s.match(/^\((\d+)\)\s*(.+)$/);
  const label = m ? m[2].trim() : s;
  const tokens = label.split(/\s*\+\s*/).map((t) => t.trim()).filter(Boolean);
  const regions = REGION_ORDER.filter((r) => tokens.includes(r));
  for (const t of tokens) if (!regions.includes(t)) regions.push(t); // jaga-jaga kalau ada region baru
  return { regionRaw: s, regionLabel: label, regions };
}

function parseRating(raw) {
  const s = clean(raw);
  if (!s) return { ratingRaw: null, ratingCode: null, ratingLabel: null };
  const m = s.match(/^\((\d+)\)\s*(.+)$/);
  return {
    ratingRaw: s,
    ratingCode: m ? Number(m[1]) : null,
    ratingLabel: m ? m[2].trim() : s,
  };
}

function parseMedia(raw) {
  const s = clean(raw);
  if (!s) return { mediaRaw: null, mediaCode: null, mediaLabel: null };
  const m = s.match(/^\(0x([0-9a-f]+)\)\s*(.+)$/i);
  return {
    mediaRaw: s,
    mediaCode: m ? `0x${m[1].toUpperCase()}` : null,
    mediaLabel: m ? m[2].trim() : s,
  };
}

function parseAkas(value) {
  const parsed = parseJsonField(value);
  if (!Array.isArray(parsed)) return [];
  const out = [];
  for (const entry of parsed) {
    if (Array.isArray(entry)) {
      const name = clean(entry[0]);
      const note = clean(entry[1]);
      if (name) out.push(note ? `${name} (${note})` : name);
    } else if (typeof entry === 'string') {
      out.push(entry);
    }
  }
  return uniqueStrings(out);
}

function parseStringArray(value) {
  const parsed = parseJsonField(value);
  if (Array.isArray(parsed)) return uniqueStrings(parsed);
  if (typeof parsed === 'string') return uniqueStrings([parsed]);
  return [];
}

function parseCoverRatings(value) {
  const parsed = parseJsonField(value);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of parsed) {
    if (!Array.isArray(entry)) continue;
    const system = clean(entry[0]);
    const code = clean(entry[1]);
    if (!system || !code) continue;
    const descriptors = Array.isArray(entry[2]) ? entry[2] : [];
    const key = `${system}|${code}|${descriptors.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ system, code, descriptors });
  }
  return out;
}

function prune(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    out[k] = v;
  }
  return out;
}

function mostFrequent(values) {
  const counts = new Map();
  for (const v of values) {
    if (!v) continue;
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  let best = null;
  let bestCount = -1;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

function fail(message) {
  console.error(`\n✗ Validasi gagal: ${message}`);
  process.exit(1);
}

// ---------- 1. baca JSON ----------

const jsonRaw = JSON.parse(readFileSync(JSON_SRC, 'utf8'));
if (!Array.isArray(jsonRaw)) fail('Title-IDs.json harus berupa array');

const jsonById = new Map();
for (const item of jsonRaw) {
  const id = clean(item?.titleid)?.toUpperCase();
  const title = clean(item?.title);
  if (!id || !ID_RE.test(id)) fail(`titleid tidak valid di JSON: ${JSON.stringify(item?.titleid)}`);
  if (!title) fail(`title kosong di JSON untuk ID ${id}`);
  if (jsonById.has(id)) fail(`titleid duplikat di JSON: ${id}`);
  jsonById.set(id, title);
}

// ---------- 2. baca SQLite ----------

const db = new DatabaseSync(DB_SRC, { readOnly: true });
const dbRows = db.prepare('SELECT * FROM TitleIDs').all();
db.close();

const dbById = new Map();
for (const row of dbRows) {
  const id = clean(row.Title_ID)?.toUpperCase();
  if (!id || !ID_RE.test(id)) fail(`Title_ID tidak valid di DB: ${JSON.stringify(row.Title_ID)}`);
  if (!clean(row.XBE_MD5)) fail(`XBE_MD5 kosong di DB untuk Title_ID ${id}`);
  if (!dbById.has(id)) dbById.set(id, []);
  dbById.get(id).push(row);
}

// ---------- 3. bentuk katalog + detail ----------

const catalogTitles = [];
const detailTitles = {};
const allIds = [...new Set([...jsonById.keys(), ...dbById.keys()])].sort();

let totalVariants = 0;

for (const id of allIds) {
  const jsonTitle = jsonById.get(id) ?? null;
  const rows = dbById.get(id) ?? [];
  const hasDetail = rows.length > 0;
  const sources = [];
  if (jsonTitle) sources.push('json');
  if (hasDetail) sources.push('db');

  const variants = rows.map((row) => {
    const region = parseRegion(row.Region);
    const rating = parseRating(row.XBE_Rating);
    const media = parseMedia(row.Media_Type);
    return prune({
      serial: clean(row.Serial_Num),
      xmid: clean(row.XMID),
      fullName: clean(row.Full_Name),
      titleName: clean(row.Title_Name),
      filename: clean(row.Filename),
      akas: parseAkas(row.AKA),
      version: clean(row.Version),
      xdk: clean(row.XDK_Ver),
      ...region,
      ...rating,
      ...media,
      coverStats: parseStringArray(row.Cover_Stats),
      coverRatings: parseCoverRatings(row.Cover_Rating),
      upc: parseStringArray(row.UPC),
      features: parseJsonField(row.Features),
      initFlags: clean(row.Init_Flags),
      entryPoint: clean(row.Entry_Point),
      certTimestamp: clean(row.Cert_Timestamp),
      redumpMd5: clean(row.Redump_MD5),
      xbeMd5: clean(row.XBE_MD5),
    });
  });
  totalVariants += variants.length;

  const fullNames = variants.map((v) => v.fullName).filter(Boolean);
  const titleNames = variants.map((v) => v.titleName).filter(Boolean);
  const dbAkas = variants.flatMap((v) => v.akas ?? []);

  // Nama utama: nama DB (paling sering muncul) → JSON title → ID
  const primaryName = mostFrequent(fullNames) || mostFrequent(titleNames) || jsonTitle || id;

  const otherNames = uniqueStrings([jsonTitle, ...fullNames, ...titleNames]).filter(
    (n) => n.toLowerCase() !== primaryName.toLowerCase()
  );
  const seenAlias = new Set(otherNames.map((n) => n.toLowerCase()));
  const aka = uniqueStrings(dbAkas).filter((n) => {
    const key = n.toLowerCase();
    if (key === primaryName.toLowerCase() || seenAlias.has(key)) return false;
    seenAlias.add(key);
    return true;
  });

  const regions = REGION_ORDER.filter((r) => variants.some((v) => (v.regions ?? []).includes(r)));
  for (const v of variants) {
    for (const r of v.regions ?? []) if (!regions.includes(r)) regions.push(r);
  }
  const ratings = uniqueStrings(variants.map((v) => v.ratingLabel));
  const mediaTypes = uniqueStrings(variants.map((v) => v.mediaLabel));
  const publisher = mostFrequent(rows.map((row) => clean(row.Publisher)).filter(Boolean));

  catalogTitles.push(
    prune({
      id,
      name: primaryName,
      alias: otherNames,
      aka,
      publisher,
      regions,
      ratings,
      mediaTypes,
      sources,
      hasDetail,
      variantsCount: variants.length > 1 ? variants.length : undefined,
    })
  );

  if (hasDetail) {
    detailTitles[id] = { variants };
  }
}

// ---------- 4. validasi ----------

const jsonOnly = catalogTitles.filter((t) => t.sources.length === 1 && t.sources[0] === 'json').length;
const dbOnly = catalogTitles.filter((t) => t.sources.length === 1 && t.sources[0] === 'db').length;
const withDetail = catalogTitles.filter((t) => t.hasDetail).length;

const checks = [
  [catalogTitles.length === EXPECTED.total, `total ID ${catalogTitles.length}, diharapkan ${EXPECTED.total}`],
  [withDetail === EXPECTED.withDetail, `ID dengan detail ${withDetail}, diharapkan ${EXPECTED.withDetail}`],
  [totalVariants === EXPECTED.variants, `total varian ${totalVariants}, diharapkan ${EXPECTED.variants}`],
  [jsonOnly === EXPECTED.jsonOnly, `JSON-only ${jsonOnly}, diharapkan ${EXPECTED.jsonOnly}`],
  [dbOnly === EXPECTED.dbOnly, `DB-only ${dbOnly}, diharapkan ${EXPECTED.dbOnly}`],
  [Object.keys(detailTitles).length === withDetail, 'jumlah key details.json tidak sama dengan hasDetail'],
];
for (const [ok, message] of checks) {
  if (!ok) fail(message);
}
const seenIds = new Set();
for (const t of catalogTitles) {
  if (!ID_RE.test(t.id)) fail(`ID katalog tidak valid: ${t.id}`);
  if (!t.name) fail(`Nama kosong untuk ${t.id}`);
  if (seenIds.has(t.id)) fail(`ID duplikat di katalog: ${t.id}`);
  seenIds.add(t.id);
  if (t.hasDetail) {
    if (!t.publisher) fail(`Publisher kosong untuk ${t.id}`);
    if (!t.regions?.length) fail(`Region kosong untuk ${t.id}`);
    if (!t.ratings?.length) fail(`Rating kosong untuk ${t.id}`);
    if (!t.mediaTypes?.length) fail(`Media type kosong untuk ${t.id}`);
    const d = detailTitles[t.id];
    if (!d || d.variants.length === 0) fail(`Detail hilang untuk ${t.id}`);
    if (d.variants.length !== (t.variantsCount ?? 1)) fail(`variantsCount tidak cocok untuk ${t.id}`);
  }
}
for (const id of Object.keys(detailTitles)) {
  if (!seenIds.has(id)) fail(`Detail untuk ID yang tidak ada di katalog: ${id}`);
}

// ---------- 5. tulis output ----------

mkdirSync(OUT_DIR, { recursive: true });

const catalog = {
  meta: {
    generatedAt: new Date().toISOString(),
    total: catalogTitles.length,
    withDetail,
    variants: totalVariants,
    jsonOnly,
    dbOnly,
  },
  titles: catalogTitles,
};

const details = {
  generatedAt: new Date().toISOString(),
  count: withDetail,
  variants: totalVariants,
  titles: detailTitles,
};

const catalogPath = path.join(OUT_DIR, 'catalog.json');
const detailsPath = path.join(OUT_DIR, 'details.json');
writeFileSync(catalogPath, JSON.stringify(catalog));
writeFileSync(detailsPath, JSON.stringify(details));

// ---------- 6. laporan ----------

const fmt = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const report = (label, file) => {
  const raw = readFileSync(file);
  const gz = gzipSync(raw);
  console.log(`  ${label.padEnd(13)} ${fmt(statSync(file).size).padStart(10)}  (gzip ${fmt(gz.length)})`);
};

console.log('\n✓ Data berhasil dibangun');
console.log(`  Katalog : ${catalogTitles.length} Title ID unik`);
console.log(`            ${withDetail} punya detail DB (${totalVariants} varian) · ${jsonOnly} JSON-only · ${dbOnly} DB-only`);
report('catalog.json', catalogPath);
report('details.json', detailsPath);
console.log(`  Output  : ${path.relative(ROOT, OUT_DIR)}${path.sep}\n`);
