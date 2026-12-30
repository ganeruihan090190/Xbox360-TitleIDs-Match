# Rencana Pengembangan UI — Xbox 360 Title IDs Checker

Status: **Draft persetujuan** (belum ada kode aplikasi yang diubah)

## 1. Tujuan

Mengubah halaman statis sederhana menjadi web app pencarian Title ID Xbox 360 yang punya UI memadai: cepat, enak dipakai di desktop & mobile, dengan detail lengkap dari database, filter, favorit, compare, export, dan URL yang bisa dibagikan.

## 2. Temuan Data

| Sumber | Isi | Catatan |
|---|---|---|
| `json/Title-IDs.json` | 5.133 entri unik (`titleid`, `title`) | ID 8 karakter hex uppercase. 119 judul non-ASCII (UTF-8 valid). |
| `MobCatsOGXboxTitleIDs.db` → tabel `TitleIDs` | 2.179 baris, 1.162 `Title_ID` unik, 22 kolom | PK `XBE_MD5`. 575 `Title_ID` punya lebih dari 1 baris (varian region/rilis/disc). |

- **Overlap:** 656 ID ada di dua sumber. **Hanya JSON:** 4.477. **Hanya DB:** 506. **Total gabungan: 5.639 `Title_ID` unik.**
- **Kolom DB yang bisa jadi filter:** `Region` (6 nilai), `XBE_Rating` (4), `Media_Type` (4), `Publisher` (108).
- **Kolom DB yang isinya string JSON (perlu di-parse):** `Features`, `Cover_Rating`, `Cover_Stats`, `UPC`.
- **Kolom jarang terisi:** `AKA` 4%, `Features` 43%, `Cover_Rating` 37%, `UPC` 38%. Kolom lain hampir lengkap.
- **Nama beda di 350 dari 656 ID overlap** (contoh JSON `Cabela's Outdoor Adventure` vs DB `Cabela's Outdoor Adventures`).
- **Aturan filter:** filter publisher/region/rating/media hanya berlaku untuk 1.162 ID yang punya data DB. ID yang hanya ada di JSON tetap muncul saat filter kosong.

## 3. Keputusan yang Sudah Dipilih

| Aspek | Pilihan |
|---|---|
| Stack | Vite + Vanilla JS (ES modules) + Tailwind CSS v4 (`@tailwindcss/vite`) |
| Data | Gabung JSON + SQLite lewat script build data (Node, `node:sqlite`, tanpa dependency tambahan) |
| Gaya UI | Dark gaming, aksen Xbox hijau |
| Fitur | Search instan + detail lengkap, filter, URL shareable + riwayat, favorit, compare, export CSV |
| Backend | Tidak ada — sepenuhnya static, state user di `localStorage` |

## 4. Arsitektur & Struktur Folder

```
360-title-IDs-checker/
├─ index.html                  # entry Vite (menggantikan index.html lama)
├─ package.json
├─ vite.config.js
├─ README.md                   # cara jalanin & build
├─ public/
│  └─ data/
│     ├─ catalog.json          # 5.639 ID ringkas → search + filter + list
│     └─ details.json          # 2.179 varian DB untuk 1.162 ID → panel detail (lazy load)
├─ scripts/
│  └─ build-data.mjs           # Title-IDs.json + SQLite → catalog.json + details.json
├─ src/
│  ├─ main.js                  # bootstrap aplikasi
│  ├─ style.css                # Tailwind + design tokens (@theme)
│  ├─ lib/
│  │  ├─ data.js               # load catalog & details, cache
│  │  ├─ search.js             # normalisasi, search, filter, sort
│  │  ├─ store.js              # state tunggal + subscribe
│  │  ├─ storage.js            # localStorage (favorit, riwayat, compare)
│  │  └─ utils.js              # debounce, clipboard, csv, url sync, toast
│  └─ ui/
│     ├─ header.js
│     ├─ search.js
│     ├─ filters.js
│     ├─ results.js
│     ├─ detail.js
│     ├─ compare.js
│     └─ toast.js
├─ json/Title-IDs.json         # sumber (tidak diubah)
├─ MobCatsOGXboxTitleIDs.db    # sumber (tidak diubah)
└─ PLAN.md
```

## 5. Pipeline Data (`scripts/build-data.mjs`)

Dijalankan dengan `npm run build:data`. Output di-commit ke repo supaya `npm run dev` langsung jalan.

### `catalog.json` (ringan, untuk search/filter)

```json
{
  "meta": { "generatedAt": "...", "total": 5639, "withDetail": 1162 },
  "titles": [
    {
      "id": "4156004D",
      "name": "Cabela's Outdoor Adventures",
      "alias": ["Cabela's Outdoor Adventure"],
      "aka": [],
      "publisher": "Activision",
      "regions": ["PAL", "Japan", "USA / Canada"],
      "regionRaw": "(7) PAL + Japan + USA / Canada",
      "rating": "T - Teen",
      "ratingRaw": "(3) T - Teen",
      "mediaTypes": ["Chihiro_MEDIA_BOARD", "XBOX DVD"],
      "mediaRaw": "(0x00000202) Chihiro_MEDIA_BOARD + XBOX DVD",
      "sources": ["json", "db"],
      "hasDetail": true
    }
  ]
}
```

### `details.json` (hanya ID yang ada di DB, di-key by `Title_ID`)

```json
{
  "4156004D": {
    "variants": [
      {
        "serial": "AV-077",
        "xmid": "AV07701W",
        "fullName": "Cabela's Outdoor Adventures",
        "titleName": "Cabela's Outdoor Adventures",
        "filename": "Cabela's Outdoor Adventures (USA, Australia)",
        "aka": [],
        "version": "0x00000001",
        "xdk": "5849",
        "coverStats": ["NTSC-U"],
        "coverRatings": [{ "system": "ESRB", "code": "03-T", "descriptors": [3, 31] }],
        "upc": ["047875751095"],
        "features": {},
        "initFlags": "(0x00000005) 64MB RAM limit + Mount Utility Drive",
        "entryPoint": "(0xA8FD45A1) Retail",
        "certTimestamp": "Sat Aug 06 06:26:41 2005",
        "redumpMd5": "c1cdbdf9eb255f1ab1e86175698a4728",
        "xbeMd5": "8BB69D6AB8C53DEE40268372D64DEFC6"
      }
    ]
  }
}
```

### Aturan pipeline

1. Normalisasi `titleid`: trim, uppercase, validasi 8 hex.
2. Nama utama: `Full_Name` → `Title_Name` → `title` JSON. Nama lain masuk `alias`/`aka` supaya tetap bisa dicari.
3. Label filter diambil dari kode di depan string DB, misal `(4) PAL` → region `PAL`; `(3) T - Teen` → `T - Teen`.
4. Field JSON-string (`Features`, `Cover_Rating`, `Cover_Stats`, `UPC`) di-parse; kalau gagal, simpan sebagai string apa adanya.
5. Field kosong/null tidak ditulis ke output biar file kecil.
6. Validasi build: jumlah total 5.639, ID unik, `hasDetail` = 1.162, tidak ada ID hilang. Build gagal kalau angka tidak cocok.

## 6. Rancangan UI/UX

### Arah visual

- **Tema:** dark gaming dengan latar hampir hitam kehijauan, aksen hijau Xbox, glow halus di area search.
- **Token warna:** `--bg #080C09`, `--surface #0F1511`, `--surface-2 #141D17`, `--border #223026`, `--text #E9F1EA`, `--muted #8FA394`, `--green #107C10`, `--lime #9BF00B`.
- **Font:** Inter untuk UI, JetBrains Mono untuk Title ID / MD5 / kode hex (via `@fontsource`, jadi tetap jalan offline).
- **Detail rasa:** badge pill untuk region/rating, kartu bersudut lembut dengan border tipis, hover glow hijau, background grid/radial halus.

### Layout

**Desktop**
- **Top bar:** nama aplikasi + logo, statistik (`5.639 Title IDs · 2.179 varian`), pintasan keyboard, tombol Favorit & Compare.
- **Hero search:** judul besar, search bar besar dengan ikon, hint `/` untuk fokus, contoh pencarian cepat.
- **Workspace 3 kolom:**
  - **Kiri — Filter:** Region, Rating, Media Type, Publisher (bisa dicari), toggle "Hanya yang punya detail lengkap", tombol Reset (dengan jumlah filter aktif).
  - **Tengah — Hasil:** toolbar (jumlah hasil, sort: Relevansi / Nama A–Z / Title ID, tombol Export CSV), chip filter aktif, daftar kartu hasil: Title ID mono, nama, publisher, pill region/rating, badge "Lengkap"/"Dasar", tombol favorit & compare.
  - **Kanan — Panel Detail (sticky):** lihat bagian fitur di bawah.
- **Compare tray:** bar mengambang di bawah kalau ada item compare; klik → modal perbandingan.

**Tablet & mobile**
- Filter jadi drawer / bottom sheet, panel detail jadi slide-over full-screen, daftar hasil 1 kolom, search tetap di atas.

### Detail fitur

1. **Search instan**
   - Cocokkan Title ID (exact, prefix, contains) dan nama/publisher/alias (case-insensitive, tahan diakritik, multi-kata).
   - Debounce ±120 ms, hasil muncul langsung, highlight bagian yang cocok.
   - `/` atau `Ctrl+K` fokus search, `↑/↓` navigasi hasil, `Enter` buka detail, `Esc` tutup.
   - Contoh chip: `4156004D`, `Halo 2`, `5841`.
2. **Panel detail**
   - Header: nama utama, alias/AKA, Title ID besar + tombol copy, tombol favorit, compare, bagikan link.
   - Ringkasan: Publisher, Region, Rating, Media Type, Cover Stats.
   - Varian (kalau > 1): tab/accordion per varian — Serial, XMID, Filename, Version, XDK, Cert Timestamp, Entry Point.
   - Bagian teknis (collapsible): UPC, Cover Rating, Features, Init Flags, Redump MD5, XBE MD5 — semua nilai teknis ada tombol copy.
   - Kalau `hasDetail = false`: tampil info dasar + catatan "Detail teknis belum tersedia untuk ID ini".
3. **Filter**
   - Region (multi-select), Rating (multi-select), Media Type (multi-select), Publisher (dropdown searchable).
   - Filter aktif ditampilkan sebagai chip yang bisa dilepas satu-satu; ada hitungan hasil per opsi.
4. **URL shareable**
   - Sinkron ke query string via `history.replaceState`: `?id=4156004D`, `?q=halo`, `?fav=1`, `?compare=ID1,ID2`, `?region=PAL&rating=T`.
   - Saat halaman dibuka, state dipulihkan dari URL (termasuk langsung membuka detail kalau ada `id`).
5. **Riwayat pencarian**
   - Simpan 8 query terakhir di `localStorage`; muncul saat search difokuskan dalam keadaan kosong; bisa dihapus.
6. **Favorit**
   - Bintang di kartu hasil & panel detail. Filter "Favorit" untuk menampilkan yang disimpan. Tersimpan di `localStorage`.
7. **Compare**
   - Maksimal 3 judul; modal berisi tabel side-by-side field utama, sel yang berbeda di-highlight. Kalau dua-duanya punya detail, tampil juga info varian.
8. **Export CSV**
   - Tombol di toolbar → download CSV hasil yang sedang terfilter: `Title ID, Nama, Publisher, Region, Rating, Media, Sumber, Punya Detail`.
9. **State & feedback**
   - Loading skeleton saat memuat katalog, error state + tombol coba lagi, empty state yang menyarankan reset filter, toast untuk copy/export/favorit.
10. **Responsif & aksesibilitas**
    - Layout adaptif desktop/tablet/mobile, fokus keyboard terlihat jelas, `aria-live` untuk jumlah hasil & toast, kontras cukup, hormati `prefers-reduced-motion`.

### State & penyimpanan

- **State aplikasi** (in-memory): `query`, `filters`, `sort`, `selectedId`, `favorites`, `compare`, `history`, `view`.
- **`localStorage`:** `x360:favorites`, `x360:history`, `x360:compare`.
- **URL params:** `id`, `q`, `fav`, `compare`, `region`, `rating`, `media`, `publisher`.
- **Data:** `catalog.json` di-load sekali saat start. `details.json` di-load saat pertama kali detail dibuka (lalu di-cache; opsional prefetch setelah idle).

## 7. Tahapan Implementasi

### Tahap 1 — Fondasi & data
- [ ] `git init` + commit awal kondisi lama (backup aman), `.gitignore` (`node_modules`, `dist`).
- [ ] Setup Vite + Tailwind v4 + font.
- [ ] Tulis `scripts/build-data.mjs` + `npm run build:data`.
- [ ] Verifikasi output: total 5.639, detail 1.162, validasi lolos, cek ukuran file & gzip.

### Tahap 2 — Logika inti
- [ ] `data.js`: loader catalog + details.
- [ ] `search.js`: normalisasi, pencarian, filter, sort, hitungan hasil.
- [ ] `store.js` + `storage.js`: state, persistensi, sinkronisasi URL.
- [ ] Cek logika lewat beberapa kasus: ID exact, prefix, nama multi-kata, filter kosong vs aktif, ID JSON-only vs DB-only.

### Tahap 3 — UI utama
- [ ] Design tokens, layout, header, hero search.
- [ ] Sidebar filter + chip filter aktif.
- [ ] Daftar hasil + kartu + state loading/error/empty.
- [ ] Panel detail (ringkasan, varian, bagian teknis, copy).
- [ ] Responsif mobile/tablet.

### Tahap 4 — Fitur lanjutan
- [ ] Favorit + filter favorit.
- [ ] Compare tray + modal perbandingan.
- [ ] Export CSV.
- [ ] Riwayat pencarian, shortcut keyboard, toast.
- [ ] Share link + restore state dari URL.

### Tahap 5 — Polish & rilis
- [ ] Audit aksesibilitas & keyboard, `prefers-reduced-motion`.
- [ ] Cek performa (ukuran load awal, waktu render 5.639 hasil).
- [ ] `npm run build`, uji `dist/` lewat `npm run preview`.
- [ ] README singkat (cara jalankan, build data, deploy).

## 8. Default yang Aku Pakai (koreksi kalau tidak setuju)

- Bahasa UI: **Indonesia** (label teknis seperti Publisher, Region, Rating, Media tetap Inggris).
- Compare maksimal **3** judul.
- Semua data user (favorit, riwayat, compare) hanya di `localStorage`, tanpa akun/backend.
- Data hasil generate (`public/data/*.json`) ikut disimpan di repo supaya langsung bisa dijalankan tanpa build ulang.
- Nama utama memakai nama dari DB kalau tersedia; nama dari JSON tetap jadi alias pencarian.
- Deploy static (Netlify/Vercel/GitHub Pages); kalau pakai GitHub Pages subpath, `base` di Vite disesuaikan.
