# Tag Laundry

Aplikasi manajemen laundry untuk HP dan desktop: pesanan, papan tahap, pembayaran, dan nota WhatsApp,
dalam bahasa Indonesia dan Inggris. Web PWA (React, MUI) + server Express + Prisma + PostgreSQL.

Yang sudah ada (Milestone 1 dan 2): seluruh sisi toko. Setup awal, login PIN, hak akses Owner/Admin di server,
pesanan sampai lunas dan diambil, foto cucian, isi cucian, jejak perubahan, Kirim Nota dan cetak 58/80 mm, pesan
"siap diambil", pelanggan dan riwayatnya, laporan uang, pengeluaran, piutang, pengembalian, serta mode offline yang
mengirim sendiri begitu tersambung.
Belum ada: aplikasi pelanggan, paket deploy, dan cadangan otomatis. Alasan tiap pilihan ada di
[keputusan](docs/decisions.md); cara mencoba offline dan pemasangan di HP ada di [uji di HP](docs/uji-di-hp.md).

## Menyiapkan di PC baru

Butuh Node 22.12+ dan PostgreSQL 17.

```powershell
npm install
$env:PGADMIN_PASSWORD_FILE = 'C:\lokasi\password-admin.txt'   # berkas berisi password admin PostgreSQL
npm run db:init -- --lan 192.168.1.8:5391                     # sekali saja; --lan opsional, untuk dicoba dari HP
npm run db:migrate
npm run build
npm run serve
```

`db:init` membuat peran `laundry_app` tanpa hak istimewa, tiga database miliknya (`laundry_app_dev`,
`laundry_app_demo`, `laundry_app_test`), dan berkas `.env*` berisi rahasia acak. Berkas itu tidak ikut git.

## Sehari-hari

| Perintah | Gunanya |
| --- | --- |
| `npm run serve` | Menyalakan ulang aplikasi di latar belakang: http://127.0.0.1:5390 dan alamat LAN di `.env` |
| `npm run onboarding:reset -- --yes` | Mengosongkan `laundry_app_dev` dan menampilkan kode setup baru, untuk mengulang onboarding |
| `npm run demo:reset` lalu `npm run serve:demo` | Mode demo berisi data contoh: http://127.0.0.1:5392 |
| `npm run admin -- setup-code` | Kode setup baru, selama toko belum disiapkan |
| `npm run admin -- reset-pin NAMA_PENGGUNA` | PIN acak baru untuk staf yang lupa; juga membuka akun yang terkunci |
| `npm run check` | Cek tipe dan semua tes sekaligus, di database dalam memori dan di PostgreSQL asli (sekitar 1 menit) |
| `npm run test:browser` | Alur sungguhan di Chrome: setup lewat WiFi, offline, dua perangkat, versi baru, semua layar, cetak (sekitar 1 menit, setelah `npm run build`) |
| `npm run typecheck`, `npm test`, `npm run test:pg` | Bagian-bagian dari `npm run check`, bila hanya perlu satu |

Jalankan `check` dan `test:browser` bergantian, tidak bersamaan: bebannya membuat tes yang mengukur waktu gagal palsu.

Kode setup tampil di `server.log` saat server pertama kali menyala. Kode berganti setiap server dinyalakan ulang.
`npm run demo:reset` juga mengosongkan foto demo. Foto dan database `.env` tidak tersentuh.
PIN demo: Sari (Owner) 135790, Dedi (Kasir) 246801, Yoga (Kurir) 975310.

## Setelah PC restart

Database memakai PostgreSQL 17 yang terpasang di Windows (layanan `postgresql-x64-17`), bukan Docker. Layanan itu
menyala sendiri bersama Windows; server aplikasi tidak. Nyalakan lagi:

```powershell
Get-Service postgresql-x64-17   # harus Running; bila tidak: Start-Service postgresql-x64-17 (sebagai administrator)
npm run serve
npm run serve:demo              # hanya bila mode demo dibutuhkan
```

Bila alamat WiFi PC berubah, ganti alamat lama di `LISTEN` dan `APP_ORIGINS` dalam `.env`, lalu `npm run serve`.

## Mode produksi

`APP_MODE=production` adalah bawaannya. Server menolak jalan bila `ALLOW_INSECURE_HTTP` masih aktif, bila
`APP_ORIGINS` bukan https, atau bila databasenya berisi data demo. Semua setelan dijelaskan di `.env.example`.
Paket deploy, cadangan data, dan runbook dikerjakan di Milestone 5.

## Letak kode

| Folder | Isi |
| --- | --- |
| `shared/` | Aturan yang dipakai server dan web: harga, tenggat, validasi, isi nota, kamus bahasa |
| `server/` | API, login, sesi, pembatas percobaan |
| `web/` | Aplikasi yang dibuka di HP dan desktop |
| `prisma/` | Model data dan migrasi |
| `scripts/` | Menyiapkan database, data demo, menyalakan server lokal |
| `tests/` | Tes unit dan API; `tests/browser/` untuk alur di Chrome |
| `uploads/` | Foto cucian. Tidak ikut git, dan harus dicadangkan bersama database |
