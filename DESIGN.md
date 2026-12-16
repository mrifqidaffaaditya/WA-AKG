# DESIGN.md — Arah Desain Global WA-AKG

> **Status: DISETUJUI** (Senpai, 16 Des 2026). Semua redesign (landing, auth, dashboard, docs, halaman legal) mengikuti file ini.
> Dial: **ENERGY 2 / RHYTHM 2 / MOTION 1**
> Dibuat untuk WA-AKG v1.7.2-beta.1.

---

## 1. Identitas: Ruang Kendali Operator

WA-AKG adalah gateway WhatsApp yang dihosting sendiri oleh orang yang mengoperasikannya. Penggunanya operator teknis: developer, tim ops, pemilik server yang memantau sesi, memproses chat, dan memanggil API.

Arah visual: **operator console yang tenang dan presisi**. Bukan landing page SaaS "premium", bukan dashboard startup dengan glow. Panel kendali: garis rambut (hairline), angka tabular, status LED, permukaan rata, satu warna sinyal yang berarti sesuatu.

Kepribadian: **kalem, jujur, efisien**. Tidak ramah berlebihan, tidak dingin. Bahasa visual mengikuti isi: data yang padat dibaca cepat, state penting (connected, disconnected, error) langsung terlihat.

Garis batasnya jelas: antislop adalah filter, file ini adalah arah. Bila bertabrakan, arah yang menang; tapi pola slop yang dinamai di §9 tetap tidak masuk.

---

## 2. Token Warna

Palet: **graphite netral (cool, hue 250) + 1 aksen sinyal hijau**.
Neutral tidak dihitung sebagai core color. Core: 2 (background, foreground). Aksen: 1 (Signal Green). Warna status hanya muncul pada state, bukan dekorasi.

### Dark (default)

```css
--background: oklch(0.16 0.01 250);
--foreground: oklch(0.96 0.005 250);
--card: oklch(0.19 0.012 250);
--card-foreground: oklch(0.96 0.005 250);
--popover: oklch(0.21 0.014 250);
--popover-foreground: oklch(0.96 0.005 250);
--primary: oklch(0.72 0.17 152);        /* Signal Green */
--primary-foreground: oklch(0.16 0.03 152);
--secondary: oklch(0.24 0.014 250);
--secondary-foreground: oklch(0.92 0.005 250);
--muted: oklch(0.23 0.012 250);
--muted-foreground: oklch(0.70 0.015 250);
--accent: oklch(0.26 0.018 250);
--accent-foreground: oklch(0.96 0.005 250);
--border: oklch(0.29 0.015 250);
--input: oklch(0.29 0.015 250);
--ring: oklch(0.72 0.17 152);
--destructive: oklch(0.62 0.20 25);
--warning: oklch(0.78 0.14 80);
--info: oklch(0.70 0.12 235);
--sidebar: oklch(0.17 0.011 250);
--sidebar-border: oklch(0.27 0.014 250);
--sidebar-accent: oklch(0.24 0.014 250);
--sidebar-accent-foreground: oklch(0.96 0.005 250);
--chart-1: oklch(0.72 0.17 152);        /* green */
--chart-2: oklch(0.70 0.12 235);        /* blue */
--chart-3: oklch(0.78 0.14 80);         /* amber */
```

### Light (toggle wajib berfungsi penuh, paritas dark)

```css
--background: oklch(0.985 0.003 250);
--foreground: oklch(0.18 0.01 250);
--card: oklch(1 0 0);
--card-foreground: oklch(0.18 0.01 250);
--popover: oklch(1 0 0);
--popover-foreground: oklch(0.18 0.01 250);
--primary: oklch(0.55 0.16 152);
--primary-foreground: oklch(0.99 0.005 152);
--secondary: oklch(0.955 0.006 250);
--secondary-foreground: oklch(0.25 0.012 250);
--muted: oklch(0.955 0.006 250);
--muted-foreground: oklch(0.45 0.015 250);
--accent: oklch(0.95 0.008 250);
--accent-foreground: oklch(0.2 0.012 250);
--border: oklch(0.89 0.008 250);
--input: oklch(0.89 0.008 250);
--ring: oklch(0.55 0.16 152);
--destructive: oklch(0.55 0.20 25);
--warning: oklch(0.62 0.14 70);
--info: oklch(0.55 0.13 235);
--sidebar: oklch(0.97 0.004 250);
--sidebar-border: oklch(0.90 0.008 250);
--sidebar-accent: oklch(0.94 0.007 250);
--sidebar-accent-foreground: oklch(0.18 0.01 250);
--chart-1: oklch(0.55 0.16 152);
--chart-2: oklch(0.55 0.13 235);
--chart-3: oklch(0.62 0.14 70);
```

Aturan pemakaian aksen:
- Signal Green hanya untuk: state `connected`/aktif, tombol aksi utama (1 per layar), focus ring, indikator sesi aktif, data series utama di chart.
- Amber hanya untuk `warning`/`reconnecting`. Red hanya `destructive`/`error`. Blue hanya `info`/tautan data.
- Tidak ada gradient, glow, atau blur hias. Permukaan solid.

---

## 3. Tipografi

- **UI: Geist Sans** (sudah terpasang, netral, tidak menarik perhatian, angka terbaca baik).
- **Data: Geist Mono** untuk JID, session id, API key, webhook payload, timestamp, angka metrik. Diberi `font-variant-numeric: tabular-nums`.
- Skala (mobile ke desktop): 12 / 13 / 14 / 16 / 20 / 28. Heading halaman di dashboard 20, section title 16, body 14, caption 12.
- Weight: 400 body, 500 label/tekanan, 600 heading. Tidak ada uppercase + letter-spacing lebar.
- Tidak ada font display tambahan untuk landing. Ukuran hero landing boleh 40-56 desktop / 30-32 mobile, satu kali saja di halaman.

---

## 4. Bentuk, Garis, Elevasi

- `--radius: 0.5rem` (8px) sebagai basis.
- Radius: input & tombol 6px (`rounded-md`), card 10px, dialog/popover 12px, chip status 4px.
- Bukan pill. Pill hanya untuk avatar bulat dan FAB bila perlu.
- Elevasi: card = permukaan + border 1px hairline. Shadow hanya untuk overlay (dialog, popover, dropdown): `0 8px 24px rgb(0 0 0 / 0.12)` dark atau `0 8px 24px rgb(0 0 0 / 0.08)` light.
- Tidak ada `backdrop-blur` di navbar, card, atau modal kecuali overlay dialog.
- Pemisah antarbagian: hairline 1px, bukan kotak bersarang.

---

## 5. Motif Identitas: "Hairline + LED"

Satu motif yang berulang di seluruh produk:
- **LED 8px kotak** (bukan bulat) sebagai indikator state: hijau menyala = connected/live, amber = warning/transisi, merah = error, outline abu = idle. Dipakai di sidebar sesi, list chat, status bar, kartu metrik.
- **Hairline** 1px sebagai pembatas dan "rel" data (baris tabel, header, daftar), menggantikan kartu-kartu bersarang.
- **Angka mono tabular** untuk semua metrik dan id.

Wordmark: teks `WA-AKG` Geist Sans 600 + satu LED hijau 8px di depannya. Logo grafis lain belum disetujui; jangan buat.

---

## 6. Per-Permukaan

### A. Landing (`/`)
- Hero: satu headline jujur tentang produk yang dihost sendiri, satu paragraf penjelas, 2 CTA spesifik ("Buka dashboard", "Baca dokumentasi API"). Tanpa eyebrow pill, tanpa badge "Beta", tanpa terminal palsu, tanpa logo "trusted by".
- Visual hero: screenshot dashboard asli (perlu aset dari Senpai; sementara `[REAL SCREENSHOT]`). Bukan skeleton bar, bukan blob.
- Section sesuai kebutuhan nyata produk: daftar kapabilitas yang benar-benar ada (sessions, auto-reply, broadcast, webhook, REST API, dashboard) dengan contoh nyata; tidak ada statistik rekaan, testimoni fiktif, atau FAQ template.
- Layout selang-seling: daftar fitur (bukan grid 6 kartu identik), satu blok kode/API nyata, satu blok "cara menjalankan" dengan langkah nyata.
- Footer: 2 kolom fungsional (Dokumen, Kode) tidak 4 kolom template.

### B. Auth (`/auth/login`, `/auth/register`)
- Satu kolom form, lebar maks 400px, di atas background netral. Brand wordmark di atas form.
- Tanpa glass, tanpa orb blur, tanpa panel gambar dekoratif.
- State error/loading/sukses jelas.

### C. Shell Dashboard
- Sidebar 240px flat, hairline kanan, latar `--sidebar`. Item aktif: latar `--sidebar-accent` + teks 500 + LED hijau; tanpa garis vertikal dekoratif.
- Topbar: permukaan solid `--background`, hairline bawah, tinggi 56px. Judul halaman + aksi utama.
- Mobile: native document scroll (tanpa inner scroll trap); bottom nav / sheet yang sama motif LED + hairline. Target tap minimal 44px.
- Konten utama: `--background`, padding 16/24, tanpa ambient glow, tanpa blob background.

### D. Halaman data (sessions, inbox, contacts, users, groups, dll.)
- Pola utama: header halaman (judul + aksi utama), lalu metrik ringkas (2-4 tile hairline + angka mono, hanya kalau angkanya nyata), lalu tabel/daftar dengan hairline rows.
- Pola kedua untuk variasi: panel detail/dua-kolom. Jangan semua halaman jadi grid kartu identik.
- Setiap tabel wajib punya empty state, loading state, error state yang jujur.
- Status ditampilkan dengan LED + teks, bukan warna saja.

### E. Chat
- Bubble tanpa shadow besar; pesan sendiri memakai tint `--primary` rendah, pesan lain `--card` + hairline.
- Bar input: permukaan solid, border 1px, radius 6px; ikut aturan keyboard mobile (`--app-vvh`) yang sudah ada.
- Media siap pakai, tanpa animasi berlebihan.

### F. Docs, Swagger, Legal, Error
- Menggunakan token dan tipografi yang sama. Halaman legal: kolom teks lebar maks 68ch, heading 20/16.
- Swagger UI dibiarkan fungsional, dibungkus permukaan yang sama (jangan atur ulang widget pihak ketiga berlebihan).

### G. Search, filter, sort (wajib untuk semua halaman daftar/kartu)
Semua halaman yang menampilkan banyak item (sessions, chat list, inbox, contacts, groups, labels, users, media, scheduler, autoreply, broadcast, notifications, sticker, webhook, api-docs, dll.) wajib punya:
- **Search** di atas daftar, input dengan ikon kaca pembesar, lebar penuh di mobile. Debounce 250ms, filter di sisi server untuk daftar besar (bukan filter seluruh data di klien).
- **Filter** sesuai kolom nyata halaman (mis. status sesi: connected/disconnected; tipe media; rentang tanggal untuk scheduler/notifications). Gunakan chip/toggle yang jelas active state-nya, bisa di-reset dalam satu tombol "Reset filter".
- **Sort** untuk tabel yang punya kolom bermakna (nama, tanggal, status), dengan indikator arah.
- **Pagination / infinite scroll** untuk daftar panjang: server-side (`take`/`skip` atau cursor), default 25-50 item, tampilkan jumlah total.
- Hasil kosong karena filter harus punya pesan sendiri, terpisah dari empty state "belum ada data".
- Di mobile, search + filter diletakkan di baris ringkas yang tidak menghalangi scroll; jangan mengorbankan tinggi layar.
- API yang dipakai harus menerima query `q`, filter, dan pagination; kalau belum ada, tambahkan di API route (jangan memuat semua baris lalu memfilter di klien).

### H. Mobile-first & user-friendly (prioritas utama)
- Setiap halaman dirancang dari 360px ke atas dulu, lalu desktop. Tidak ada horizontal overflow, teks tidak keluar container, tap target minimal 44px.
- Aksi utama selalu terjangkau ibu jari di mobile; tabel lebar berubah jadi daftar kartu/baris ringkas, bukan scroll horizontal paksa.
- Bahasa UI jelas dan konsisten, hasil aksi selalu ada feedback (toast, perubahan state, atau pesan error yang menyebut sebabnya).

---

## 7. Motion (MOTION 1)

- Transisi hanya untuk feedback: hover, focus, buka/tutup menu, kembalinya state. Durasi 120-160ms, ease-out standar.
- Tidak ada float, pulse-glow, bounce, parallax, atau animasi masuk berulang.
- Loading memakai spinner tipis atau skeleton datar tanpa shimmer gradasi.
- Hormati `prefers-reduced-motion`.

---

## 8. Voice Copy (UI)

- Bahasa mengikuti locale (`id-ID` / `en`), kalimat pendek, kata kerja spesifik.
- CTA spesifik: "Hubungkan sesi", "Salin API key", "Kirim pesan", "Buka log webhook". Bukan "Get Started"/"Learn More".
- Tanpa kata bombastis: Premium, Powerful, Seamless, Revolutionary, AI-Powered, Next Generation.
- Tanpa em dash. Gunakan koma, titik, titik dua, atau tanda kurung.
- Placeholder ditulis jujur: "Belum ada sesi", "Data belum tersedia", `[REAL DATA]`.

---

## 9. Yang Tidak Masuk ke Arah Ini

Dari audit slop saat ini, hal berikut dihapus di seluruh halaman:
- Navbar floating glass, orb blur mengambang, `animate-float`, `animate-pulse-glow`, `text-gradient`, glow pada logo.
- Kartu dengan shadow lembut di semua komponen, glass panel, badge pill dengan titik + glow.
- Grid kartu fitur 6-8 buah yang identik, "How it works" 3 langkah ikon bulat, harga 3 kolom, footer 4 kolom template.
- Ikon sparkle/bot/robot sebagai ikon fitur, panah `→` di tiap tombol.
- Klaim "Premium" / "trusted by" / statistik tanpa sumber.
- Default dark "karena keren": dark di sini karena produk ini tool operator, dan light mode tetap harus berfungsi setara.

---

## 10. Aset & Konfirmasi

- Logo: wordmark teks + LED (lihat §5). Logo lain menunggu persetujuan Senpai.
- Screenshot landing: perlu capture dashboard baru setelah redesign, disiapkan Senpai atau diambil dari build lokal saat serah terima. Sebelum ada, pakai placeholder `[REAL SCREENSHOT]`.
- Avatar/foto tim: tidak ada.

---

## 11. Rencana Penerapan (global)

| Tahap | Cakupan | Catatan |
|---|---|---|
| 1 | Token `globals.css` (warna, radius, font, `--app-vvh` tetap) | ganti seluruh token light/dark, hapus utility glow/gradient |
| 2 | Shell dashboard: sidebar, topbar, mobile-nav | pakai motif hairline + LED |
| 3 | Landing `/` + auth (`login`, `register`) | butuh approval aset screenshot |
| 4 | Dashboard inti: `dashboard`, `chat`, `sessions`, `inbox`, `contacts` | batch pertama |
| 5 | Sisa halaman dashboard (users, groups, broadcast, autoreply, scheduler, sticker, labels, media, notifications, profile, settings, webhook, api-docs, swagger, system-monitor, interactive, sessions/access, bot-settings) | batch per area |
| 6 | Legal (`terms`, `privacy`), `docs`, `error` | token yang sama |

Tiap tahap ditutup dengan laporan Delivery Gate mode DURING (PASS/FAIL + bukti).

---

## 12. Data & Database (catatan, dikerjakan saat menyentuh halaman)

- Search/filter/sort sebaiknya dijalankan di server (Prisma `where`, `orderBy`, `take`/`skip`), bukan memuat semua data ke klien.
- Tambahkan index Prisma untuk kolom yang sering difilter/dicari (mis. `name`, `jid`, `status`, `createdAt`) bila belum ada, dengan migrasi yang aman.
- Cache database (Redis/query cache) **ditunda** sampai redesign selesai; evaluasi terpisah setelah pengukuran nyata.
