# Keputusan

Pilihan yang diambil tanpa bertanya, beserta alasannya. Semuanya bisa diubah.

## Data

| Keputusan | Alasan |
| --- | --- |
| Satu instalasi = satu usaha dengan banyak cabang | Paling sederhana untuk satu pemilik. Layanan dan harga berlaku untuk semua cabang; pesanan, pelanggan, dan nomor tag milik masing-masing cabang |
| Uang integer rupiah, jumlah layanan dalam perseratus (4,5 kg = 450) | Tidak ada selisih pembulatan. Per kg dan m² boleh pecahan, per item harus bulat |
| Harga dan nama layanan disalin ke pesanan | Harga baru tidak mengubah nota lama. Edit pesanan lama tetap memakai harga lamanya selama kecepatannya sama |
| ID pesanan, pelanggan, dan pembayaran dibuat perangkat | Kiriman ulang tidak membuat data ganda. ID sama dengan isi berbeda ditolak, bukan ditimpa |
| Perubahan di satu cabang berjalan berurutan (baris cabang dikunci) | Nomor tag tidak kembar, sisa bayar tidak balapan, dan kursor sinkron tidak melewatkan apa pun. Cukup untuk ritme satu toko |
| Tenggat mengikuti layanan terlama, dihitung dari jam terima | Mengubah catatan atau isi cucian tidak menggeser tenggat |
| Pesanan boleh diambil walau belum lunas, setelah konfirmasi | Piutang memang terjadi di laundry; sisanya tetap tercatat |
| Pembatalan tidak menghapus pembayaran | Layar mengingatkan uang yang harus dikembalikan. Pencatatan pengembalian masuk laporan uang di Milestone 2 |

## Keamanan

| Keputusan | Alasan |
| --- | --- |
| Setup butuh kode dari konsol server | Tanpa itu, siapa pun di jaringan bisa mendahului menjadi Owner |
| PIN 6 angka, pola mudah ditolak, disimpan dengan scrypt + rahasia server (`PIN_PEPPER`) | PIN pendek mudah ditebak bila databasenya bocor. Bila `PIN_PEPPER` hilang, semua PIN harus diganti lewat `npm run admin` |
| 5 PIN salah mengunci akun 5 menit, berlipat sampai 4 jam; 30 percobaan mengunci satu alamat | Tersimpan di database, jadi tetap berlaku setelah server restart. Akibatnya, orang iseng bisa mengunci akun orang lain untuk sementara; Owner bisa membukanya dengan mengganti PIN staf, atau lewat `npm run admin -- reset-pin` |
| Layar masuk hanya menampilkan orang yang pernah masuk di perangkat itu | Server tidak membocorkan daftar staf |
| Sesi berakhir setelah 12 jam tidak dipakai, paling lama 7 hari | Satu hari kerja tanpa mengetik PIN berulang |
| Mengganti PIN, peran, atau menonaktifkan staf mematikan sesinya saat itu juga | HP yang hilang tidak tetap terbuka |
| Admin tidak bisa membuka pengaturan harga, staf, dan profil toko | Ditegakkan di server, bukan hanya disembunyikan |

## Bahasa dan tampilan

| Keputusan | Alasan |
| --- | --- |
| Bahasa aplikasi disimpan per perangkat, bahasa nota per toko dan bisa diganti saat mengirim | Staf dan pelanggan bisa berbeda bahasa |
| Kamus sendiri di TypeScript, tanpa pustaka i18n | Hanya dua bahasa. Kunci atau parameter yang hilang langsung gagal di typecheck, dan ada tes yang mencari teks yang ditulis langsung di layar |
| Layanan punya nama Inggris opsional | Bila kosong, nama aslinya dipakai |
| Nota pesanan terlambat menulis "masih dikerjakan, kami kabari saat siap" | Keputusan Dayat: jangan menulis perkiraan yang sudah lewat |
| Isian yang belum disimpan ditahan dengan pertanyaan saat pindah halaman | Pesanan setengah jadi tidak hilang karena salah tekan |

## Teknis

| Keputusan | Alasan |
| --- | --- |
| PostgreSQL yang terpasang di PC untuk pengembangan, bukan container | Dayat menyediakan kredensialnya untuk aplikasi ini. Container hanya cadangan bila kredensial itu tidak ada; Docker Compose dikerjakan di Milestone 5 |
| Prisma 7.10, bukan 8 | Prisma 8.0.1 baru keluar 22 Desember 2026, dan adaptor PostgreSQL dalam memori untuk tes dibuat untuk seri 7 |
| `overrides` untuk `mysql2` dan `effect` di `package.json` | Versi bawaan alat Prisma punya celah yang sudah ditambal. Keduanya tidak dipakai aplikasi saat berjalan |
| Data API tidak disimpan service worker | Data pelanggan tidak tertinggal di perangkat. Antrean offline yang dirancang benar masuk Milestone 2 |
| Pembaruan antar perangkat lewat pengecekan tiap 15 detik | Cukup untuk papan tahap, tanpa koneksi yang terus terbuka |

Peringatan `client.query()` di log berasal dari adaptor PostgreSQL milik Prisma, bukan dari kode aplikasi. Tidak
berpengaruh pada `pg` 8 yang dipakai sekarang; perlu dicek lagi sebelum naik ke `pg` 9.
