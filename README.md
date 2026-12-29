# Washee

Aplikasi manajemen laundry untuk HP, tablet, dan desktop: pesanan, papan tahap, pembayaran, nota WhatsApp,
antar-jemput, dan aplikasi untuk pelanggannya, dalam bahasa Indonesia dan Inggris. Web PWA (React, MUI) + server
Express + Prisma + PostgreSQL.

## Siapkan toko

- Dari Hari Ini, buka kartu **Siapkan toko** atau ketuk roda gigi di foto profil. Hanya Owner yang bisa mengatur QRIS dan WhatsApp.
- Saat memperbarui pemasangan lama, cadangkan data dan terapkan migrasi tambahan `20261230090000_setup_guide` tanpa mereset demo. Bangun paket di PC terlebih dahulu.
- Batasi akses demo selama penyiapan. Masuk sebagai Owner, pilih **Ganti PIN** dan gunakan PIN pribadi. Ganti juga PIN staf sebelum memakai nomor atau QRIS sungguhan.
- Pilih foto QRIS statis. HP membacanya tanpa mengunggah foto. Periksa nama dan kota penerima sebelum menekan **Pakai QRIS ini**.
- Untuk WhatsApp toko, isi ketiga variabel `GOWA_URL`, `GOWA_USER` dan `GOWA_PASSWORD` di server. Pakai GoWA lokal multi-perangkat dengan slot khusus `washee` dan alamat publik HTTPS di `APP_ORIGINS` untuk tautan pelanggan.
- Buka WhatsApp di Pengaturan, masukkan nomor toko dan tautkan perangkat lewat kode atau pindai QR dari HP lain. Periksa nomor yang tampil sebelum mencoba pesan uji. GoWA memakai WhatsApp Web dan bukan layanan resmi WhatsApp.
- Tanpa konfigurasi GoWA, langkah WhatsApp disembunyikan dan nota dibuka di HP. Saat koneksi toko putus, periksa chat sebelum mengirim ulang.
- Cek harga selesai setelah Owner menyimpan layanan atau memilih **Harga sudah benar**. Membuka daftar harga saja belum dihitung.

## Demo

Demo publik berisi data contoh, bukan toko sungguhan: https://washee.digiserv.id
Aplikasi pelanggannya: https://washee.digiserv.id/c/

PIN contoh tidak ditampilkan di layar masuk. QRIS di demo bisa dipindai sungguhan, jadi uang bisa masuk ke
merchant yang tercetak. Aplikasi tidak menandai lunas sendiri; kasir tetap menekan Catat setelah dana masuk.

Tangkapan layar HP dari demo. QR pembayaran ditutup supaya tidak bisa dipindai.

<p>
<img src="docs/demo/01-hari-ini.png" width="180" alt="Hari ini">
<img src="docs/demo/02-papan.png" width="180" alt="Lacak Laundry">
<img src="docs/demo/03-pesanan.png" width="180" alt="Pesanan">
<img src="docs/demo/04-nota-qris.png" width="180" alt="Kirim nota">
<img src="docs/demo/05-pelanggan.png" width="180" alt="Halaman pelanggan">
<img src="docs/demo/06-pelanggan-qris.png" width="180" alt="Bayar QRIS">
<img src="docs/demo/07-uang.png" width="180" alt="Laporan uang">
</p>

## Yang sudah ada

**Sisi toko.** Setup awal, login PIN, hak akses Owner/Admin di server, pesanan sampai lunas dan diambil, foto cucian, isi
cucian, jejak perubahan, Kirim Nota dan cetak 58/80 mm, pesan "siap diambil", pelanggan dan riwayatnya, laporan uang,
pengeluaran, piutang, pengembalian, serta mode offline yang mengirim sendiri begitu tersambung. Stok bahan dan harga beli,
HPP di laporan Owner, titik rumah untuk arah kurir, dan QRIS dari foto kode statis toko. WhatsApp toko mengirim gambar
QRIS sesuai sisa tagihan dengan nota sebagai keterangan. Pesanan lunas atau toko tanpa QRIS mendapat nota teks.
Dari HP sendiri, chat berisi teks dan tautan bayar bila ada QRIS, sisa tagihan dan alamat lacak yang bisa dibuka pelanggan.
Owner memilih stiker lunas dan memakai nomor tag atau tidak di Pengaturan; pilihannya berlaku untuk seluruh toko.

**Sisi pelanggan.** Link lacak dan nota tanpa pasang aplikasi, pesan dari rumah dengan atau tanpa akun, antar-jemput
dengan layar kurir, saldo, paket kiloan, poin, dan kode promo. Aplikasinya dibuka di `/c/`. Pesan online dan poin mati
sampai Owner menyalakannya di Pengaturan > Pesan online, antar-jemput, poin.

Belum dibangun: QR di tas, rak, absensi, banyak cabang di layar staf, penghitung mesin, dan ringkasan AI. Paket produksi
toko sungguhan (cadangan dan runbook) masih Milestone 5. Demo di atas bukan pintu itu. Alasan tiap pilihan ada di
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
| `npm run demo:reset` lalu `npm run serve:demo` | Mode demo berisi data contoh: http://127.0.0.1:5392, aplikasi pelanggannya di http://127.0.0.1:5392/c/ |
| `npm run admin -- setup-code` | Kode setup baru, selama toko belum disiapkan |
| `npm run admin -- reset-pin NAMA_PENGGUNA` | PIN acak baru untuk staf yang lupa; juga membuka akun yang terkunci |
| `npm run check` | Cek tipe dan semua tes sekaligus, di database dalam memori dan di PostgreSQL asli (sekitar 1 menit) |
| `npm run test:browser` | Alur sungguhan di Chrome: setup lewat WiFi, offline, dua perangkat, versi baru, perjalanan pelanggan, semua layar toko, kurir, dan pelanggan, stiker lunas dan nomor tag, Siapkan toko dengan GoWA tiruan, cetak, tablet mendatar (maksimal empat alur bersamaan, setelah `npm run build`) |
| `npm run typecheck`, `npm test`, `npm run test:pg` | Bagian-bagian dari `npm run check`, bila hanya perlu satu |

Jalankan `check` dan `test:browser` bergantian, tidak bersamaan: bebannya membuat tes yang mengukur waktu gagal palsu.

Kode setup tampil di `server.log` saat server pertama kali menyala. Kode berganti setiap server dinyalakan ulang.
`npm run demo:reset` juga mengosongkan foto demo. Foto dan database `.env` tidak tersentuh.
Akun contoh staf dan pelanggan hanya untuk tes lokal. Layar masuk tidak menampilkan PIN. Kode promo demo: `HEMAT10` dan `KENALAN`.

Link yang dikirim ke pelanggan memakai alamat yang sedang dibuka staf. Selama itu alamat WiFi (http), link-nya hanya
terbuka di WiFi toko; layarnya mengatakan hal yang sama.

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
| `web/` | Aplikasi toko (`/`) dan aplikasi pelanggan (`/c/`, kodenya di `web/src/customer/`) |
| `prisma/` | Model data dan migrasi |
| `scripts/` | Menyiapkan database, data demo, menyalakan server lokal |
| `tests/` | Tes unit dan API; `tests/browser/` untuk alur di Chrome |
| `uploads/` | Foto cucian. Tidak ikut git, dan harus dicadangkan bersama database |
