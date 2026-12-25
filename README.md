# Tag Laundry

Aplikasi manajemen laundry untuk HP dan desktop: pesanan, papan tahap, pembayaran, dan nota WhatsApp,
dalam bahasa Indonesia dan Inggris. Web PWA (React, MUI) + server Express + Prisma + PostgreSQL.

Yang sudah ada (Milestone 1): setup awal, login PIN, hak akses Owner/Admin di server, pesanan sampai lunas dan
diambil, isi cucian, jejak perubahan, Kirim Nota, dan pengaturan toko, layanan, serta staf.
Belum ada: antrean offline, foto, laporan uang, aplikasi pelanggan (lihat [keputusan](docs/decisions.md)).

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
| `npm run typecheck`, `npm test` | Cek tipe, dan semua tes memakai PostgreSQL dalam memori |
| `npm run test:pg` | Tes yang sama di PostgreSQL asli (`laundry_app_test`) |

Kode setup tampil di `server.log` saat server pertama kali menyala. Kode berganti setiap server dinyalakan ulang.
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
| `tests/` | Tes unit dan API |
