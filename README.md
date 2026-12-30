# Xbox 360 Title IDs Checker

Web app statis untuk mencari **Title ID** game Xbox 360 dan melihat detailnya: publisher, region, rating, media type, varian rilis, sampai UPC dan checksum MD5. Dibangun dengan Vite + Vanilla JS + Tailwind CSS v4, tanpa backend — semua data user tersimpan di browser.

## Fitur

- **Pencarian instan** berdasarkan Title ID (exact / prefix / potongan), nama game, nama lain (alias/AKA), dan publisher. Tahan huruf besar-kecil, diakritik, dan multi-kata, dengan highlight bagian yang cocok.
- **Panel detail** untuk 1.162 judul yang punya data database: metadata, tab varian (Serial, XMID, Filename, Region/Rating/Media mentah, Version, XDK, Cover Stats, UPC, Features, Init Flags, Entry Point, Cert Timestamp, Redump MD5, XBE MD5), tombol salin di tiap nilai teknis, dan tombol bagikan link.
- **Filter** Region, Rating, Media Type, dan Publisher (bisa dicari) dengan hitungan hasil per opsi, chip filter aktif yang bisa dilepas satu-satu, dan tombol reset.
- **Urutan** hasil: Relevansi, Nama A–Z, Nama Z–A, Title ID.
- **Favorit** dan **Compare** (maksimal 3 judul, modal perbandingan dengan highlight baris yang berbeda) — tersimpan di `localStorage`.
- **Riwayat pencarian** (8 query terakhir) yang muncul saat kolom pencarian kosong.
- **Export CSV** dari hasil yang sedang terfilter (10 kolom, termasuk nama lain dan jumlah varian).
- **URL shareable**: pencarian, filter, favorit, compare, detail, dan urutan tercermin di query string dan dipulihkan saat halaman dibuka.
- **Responsif** desktop / tablet / mobile (drawer filter & drawer detail), dukungan keyboard penuh, `aria-live`, dan `prefers-reduced-motion`.

## Data

| Sumber | Isi |
|---|---|
| `json/Title-IDs.json` | 5.133 judul unik (`titleid`, `title`) |
| `MobCatsOGXboxTitleIDs.db` (tabel `TitleIDs`) | 2.179 baris, 1.162 `Title_ID` unik, 108 publisher |

Hasil gabungan yang dipakai aplikasi:

- **5.639 Title ID unik**
- **1.162** punya detail database (2.179 varian)
- **4.477** hanya dari JSON, **506** hanya dari database, **656** ada di keduanya

Data diolah oleh `scripts/build-data.mjs` menjadi dua file di `public/data/` (sudah ikut di repo):

- `catalog.json` — 5.639 ID ringkas untuk pencarian, filter, dan daftar hasil (643,7 KB, gzip ~90,5 KB)
- `details.json` — 2.179 varian DB untuk 1.162 ID, di-load lazy saat detail dibuka / di-prefetch setelah halaman idle (1.678 KB, gzip ~234,8 KB)

## Menjalankan

Butuh **Node.js 22.13+** (dipakai oleh `node:sqlite` saat build data).

```bash
npm install      # pasang dependency
npm run dev      # server pengembangan Vite (http://localhost:5173)
npm run build    # build produksi ke folder dist/
npm run preview  # jalankan hasil build
```

Build ulang data (hanya bila `json/Title-IDs.json` atau `MobCatsOGXboxTitleIDs.db` berubah; akan muncul `ExperimentalWarning` dari `node:sqlite` — normal):

```bash
npm run build:data
```

Script akan memvalidasi jumlah total, ID unik, jumlah berdetail, dan kelengkapan field penting; build gagal jika ada yang tidak cocok.

## Pintasan keyboard

| Tombol | Aksi |
|---|---|
| `/` atau `Ctrl/Cmd + K` | Fokus ke kolom pencarian |
| `↑` / `↓` | Pindah fokus ke hasil sebelumnya / berikutnya |
| `Enter` | Buka detail judul (dari search atau kartu hasil yang fokus) |
| `Esc` | Tutup modal compare → drawer filter → detail → dropdown riwayat / bersihkan query |

## URL & penyimpanan

Query string yang dipakai: `id`, `q`, `fav=1`, `compare=ID1,ID2`, `region`, `rating`, `media`, `publisher` (boleh berulang), dan `sort`. Contoh:

```
/?q=halo+2&id=4D530064
/?region=PAL&rating=T+-+Teen&sort=name-asc
/?compare=4D530064,4156004D
```

`localStorage` key: `x360:favorites`, `x360:history`, `x360:compare`.

## Struktur folder

```
├─ index.html                  # shell HTML aplikasi
├─ vite.config.js              # base './' + plugin Tailwind v4
├─ scripts/build-data.mjs      # pipeline JSON + SQLite → public/data/*.json
├─ public/data/                # catalog.json, details.json (hasil generate)
├─ src/
│  ├─ main.js                  # state, loader, URL sync, event, keyboard
│  ├─ style.css                # Tailwind v4 @theme + komponen custom
│  ├─ lib/                     # search.js, storage.js, utils.js
│  └─ ui/                      # icons, filters, results, detail, compare, toast
├─ json/Title-IDs.json         # sumber data (tidak diubah)
├─ MobCatsOGXboxTitleIDs.db    # sumber data (tidak diubah)
└─ PLAN.md                     # rencana & catatan implementasi
```

## Deploy

`npm run build` menghasilkan situs statis di `dist/`. Karena `vite.config.js` memakai `base: './'` dan data diambil relatif lewat `import.meta.env.BASE_URL`, folder `dist/` bisa ditaruh di root domain maupun subpath (mis. GitHub Pages, Netlify, Vercel, Cloudflare Pages) tanpa konfigurasi tambahan. Semua routing memakai query string, jadi tidak perlu aturan rewrite SPA.
