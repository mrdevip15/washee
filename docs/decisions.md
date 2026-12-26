# Keputusan

Pilihan yang diambil tanpa bertanya, beserta alasannya. Semuanya bisa diubah.

**Menunggu Dayat.** Empat bawaan ini menyangkut cara toko bekerja, jadi perlu jawaban sebelum dipakai sungguhan:

1. Nota pesanan terlambat menulis "masih dikerjakan, kami kabari saat siap", tanpa perkiraan jam baru.
2. Admin boleh mencatat pengeluaran dan pengembalian uang. Omzet dan laba tetap hanya untuk Owner.
3. Perangkat berhenti menampilkan data setelah 7 hari tanpa bertemu server.
4. Foto cucian disimpan tanpa batas waktu; belum ada penghapusan otomatis.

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
| Pembatalan tidak menghapus pembayaran | Layar menunjukkan uang yang harus dikembalikan sampai pengembaliannya dicatat |
| Pengembalian adalah catatan sendiri, paling banyak sebesar uang yang masih dipegang | Pembayaran lama tidak pernah diubah, jadi laporan kemarin tidak berubah diam-diam |
| Waktu kejadian dan waktu tercatat disimpan terpisah | Uang yang diterima kemarin saat offline masuk laporan kemarin. Semua waktu disimpan dalam UTC; hari dihitung menurut zona waktu cabang |

## Uang

| Keputusan | Alasan |
| --- | --- |
| Laba = uang masuk - pengembalian - pengeluaran | Berbasis kas, sama dengan isi laci dan rekening. Rumusnya tertulis di layar laporan |
| Omzet ditampilkan terpisah: nilai pesanan yang diterima pada rentang itu, sudah dibayar atau belum, tanpa pesanan batal | Omzet dan uang masuk hampir selalu berbeda; menyamakannya membuat piutang terlihat seperti laba |
| Laporan omzet dan laba hanya untuk Owner, ditegakkan di server | Admin mendapat tab Uang yang isinya Pengeluaran dan Piutang |
| Admin boleh mencatat pengeluaran dan pengembalian di cabangnya, dan hanya melihat serta mengoreksi pengeluarannya sendiri | Bawaan yang bisa diubah. Kasir perlu mencatat beli plastik tanpa menunggu Owner, tetapi tidak perlu tahu gaji orang lain |
| Pengeluaran tidak pernah dihapus | Koreksi menyimpan nilai lama dan baru, pembatalan wajib beralasan |
| Piutang dihitung per pesanan | Kelebihan bayar di satu pesanan tidak menutupi utang di pesanan lain |
| Pengeluaran baru bisa dicatat saat offline; mengoreksi, membatalkan, dan membuka laporan butuh sambungan | Beli plastik terjadi kapan saja, sedangkan laporan dari data setengah lengkap menyesatkan |

## Offline dan sinkronisasi

| Keputusan | Alasan |
| --- | --- |
| Setiap perubahan pesanan masuk antrean di perangkat dulu, juga saat tersambung | Satu jalur untuk dua keadaan, jadi putus di tengah kirim tidak punya cerita sendiri |
| Antrean dikirim berurutan. ID perubahan dipakai sebagai ID di server | Kiriman ulang karena jawaban hilang atau aplikasi ditutup tidak membuat pesanan atau uang ganda |
| Pesanan offline memakai kode sementara empat huruf/angka (misalnya JFQ9), lalu nomor tag dari server | Nomor tidak bisa dijanjikan tanpa server. Kode itu tertulis "sementara" di layar, nota, cetakan, dan teks WhatsApp, lalu tetap terlihat di pesanan supaya tag kertasnya bisa dicocokkan |
| Yang ditolak server masuk daftar "Perlu dicek" dengan dua versi dan pilihan yang jelas | Tidak ada perubahan yang hilang diam-diam. Uang yang sudah diterima selalu bisa dicatat, atau dilepas dengan jejak |
| Ubahan rincian hanya bentrok dengan ubahan rincian lain (`editRev`), bukan dengan tahap atau pembayaran | Dua orang yang mengerjakan hal berbeda pada satu pesanan tidak perlu ditanyai |
| Harga yang pernah berlaku diterima untuk pesanan offline (`ServicePrice`) | Pelanggan sudah diberi harga itu. Harga karangan tetap ditolak |
| Jam kejadian = jam server dikurangi lama menunggu, dijepit paling lama 45 hari dan tidak sebelum perangkat itu terakhir bertemu server | Jam HP yang salah tidak merusak laporan. Yang dijepit ditandai "jam perangkat meragukan" di jejaknya |
| Antrean milik orang yang membuatnya. Orang lain hanya bisa mengirimkannya dengan sengaja, dan kedua nama tercatat | Pekerjaan Dedi tidak tercatat sebagai pekerjaan Sari |
| Sesi habis, keluar, atau akun dinonaktifkan tidak menghapus antrean; salinan data pelanggan dihapus | Keluar dengan antrean lewat peringatan dulu. Akun yang dinonaktifkan tidak bisa membaca data toko lagi, tetapi uang yang belum terkirim tetap terlihat di perangkat itu |
| Salinan di perangkat dibatasi: pesanan berjalan, yang selesai 3 hari terakhir, dan pelanggan yang memesan dalam 180 hari (paling banyak 1.000) | Cukup untuk melayani tanpa sambungan, tanpa memindahkan seluruh buku pelanggan ke setiap HP |
| Data di perangkat tidak dienkripsi | Kuncinya harus ikut tersimpan di perangkat yang sama, jadi tidak menambah pengaman. Pengamannya kunci layar HP, keluar dari aplikasi, dan batas 7 hari |
| Dua tab dijaga lewat satu baris sewa di IndexedDB, bukan Web Locks | Web Locks tidak ada di alamat http biasa. `storage.persist` juga hanya diminta bila tersedia |
| Versi baru menunggu selama ada formulir terbuka | Isian tidak hilang. Isi antrean bernomor versi, dan server baru tetap menerima bentuk lama |

## Foto

| Keputusan | Alasan |
| --- | --- |
| Paling banyak 6 foto per pesanan, dikecilkan di perangkat, batas 1 MB per foto | Cukup untuk bukti noda, tetap ringan di kuota |
| Lokasi dan metadata lain dibuang di perangkat, lalu sekali lagi di server | Server tidak mempercayai isi kiriman; jenis berkas diperiksa dari isinya, bukan namanya |
| Foto hanya bisa dibuka lewat login dan cabangnya, tanpa alamat publik dan tanpa cache | Foto cucian termasuk data pelanggan |
| Berkas disimpan di `PHOTO_DIR` (bawaan `uploads/photos`, demo `uploads/demo-photos`), bukan di database atau git | Database tetap kecil. **Milestone 5 harus mencadangkan folder ini bersama database** |
| Foto contoh di demo dibuat ulang dari ilustrasi aplikasi | Tidak ada foto pelanggan di repo |

## Pesan dan cetak

| Keputusan | Alasan |
| --- | --- |
| Aplikasi menyiapkan teks dan membuka chat WhatsApp; orangnya yang menekan kirim | Catatannya "chat dibuka", tidak pernah "terkirim", karena aplikasi memang tidak tahu |
| Sekali chat "siap diambil" dibuka, tombolnya berganti menjadi "Ingatkan lagi" disertai kapan chat terakhir dibuka | Kasir tahu siapa yang sudah dikabari. Tidak ada pengiriman otomatis |
| Nota dicetak lewat dialog cetak browser, lebar 58 atau 80 mm | Jalan dengan printer apa pun yang dikenal perangkatnya. Cetak langsung lewat Bluetooth ditunda sampai ada printer yang bisa dicoba |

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
| Nota pesanan terlambat menulis "masih dikerjakan, kami kabari saat siap" | Pilihan bawaan Einstein, **belum dikonfirmasi Dayat**. Alasannya: perkiraan yang sudah lewat membingungkan pelanggan |
| Lima tab: Hari Ini, Papan, Pelanggan, Uang, Pengaturan | Uang di Hari Ini dan laporan hanya muncul untuk Owner; Admin melihat pekerjaan dan piutang |
| Isian yang belum disimpan ditahan dengan pertanyaan saat pindah halaman | Pesanan setengah jadi tidak hilang karena salah tekan |

## Teknis

| Keputusan | Alasan |
| --- | --- |
| PostgreSQL yang terpasang di PC untuk pengembangan, bukan container | Dayat menyediakan kredensialnya untuk aplikasi ini. Container hanya cadangan bila kredensial itu tidak ada; Docker Compose dikerjakan di Milestone 5 |
| Prisma 7.10, bukan 8 | Prisma 8.0.1 baru keluar 22 Desember 2026, dan adaptor PostgreSQL dalam memori untuk tes dibuat untuk seri 7 |
| `overrides` untuk `mysql2` dan `effect` di `package.json` | Versi bawaan alat Prisma punya celah yang sudah ditambal. Keduanya tidak dipakai aplikasi saat berjalan |
| Service worker hanya menyimpan berkas aplikasi, tidak pernah jawaban API | Data untuk mode offline disimpan sendiri di IndexedDB, supaya isinya terbatas dan bisa dihapus saat keluar (menggantikan keputusan Milestone 1 bahwa tidak ada data sama sekali di perangkat) |
| Dexie untuk IndexedDB | Transaksi dan pembaruan layar antar tab sudah teruji; menulisnya sendiri lebih berisiko |
| Uji browser memakai Chrome yang terpasang (`playwright-core`) | Tidak perlu mengunduh browser lain. Service worker, tutup-buka aplikasi, dan cetak hanya bisa dibuktikan di browser sungguhan |
| Di uji lokal, nama cookie memuat port | Cookie tidak membedakan port, jadi masuk ke demo dulu mengeluarkan orang dari aplikasinya |
| Pembaruan antar perangkat lewat pengecekan tiap 15 detik | Cukup untuk papan tahap, tanpa koneksi yang terus terbuka |

Peringatan `client.query()` di log berasal dari adaptor PostgreSQL milik Prisma, bukan dari kode aplikasi. Tidak
berpengaruh pada `pg` 8 yang dipakai sekarang; perlu dicek lagi sebelum naik ke `pg` 9.
