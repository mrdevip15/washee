# Keputusan

Pilihan yang diambil tanpa bertanya, beserta alasannya. Semuanya bisa diubah.

**Menunggu Dayat.** Bawaan ini menyangkut cara toko bekerja, jadi perlu jawaban sebelum dipakai sungguhan:

1. Nota pesanan terlambat menulis "masih dikerjakan, kami kabari saat siap", tanpa perkiraan jam baru.
2. Admin boleh mencatat pengeluaran dan pengembalian uang. Omzet dan laba tetap hanya untuk Owner.
3. Perangkat berhenti menampilkan data setelah 7 hari tanpa bertemu server.
4. Foto cucian disimpan tanpa batas waktu; belum ada penghapusan otomatis.
5. Pesan online, formulir tanpa akun, dan poin semuanya **mati** sampai Owner menyalakannya dan mengisi angkanya.
6. Kurir memakai akun Admin biasa, jadi ia juga bisa membuka pesanan dan pelanggan cabangnya.
7. Uang yang kembali saat paket ditutup diisi tangan, bukan dihitung otomatis dari sisa kg.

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
| QRIS di kasir memakai kode statis toko, lalu nominal pesanan disisipkan ke QR | Sama dengan pola UMKM POS, tanpa akun payment gateway. Aplikasi tidak menerima kabar dari bank, jadi kasir tetap menekan Catat setelah dana masuk |
| Omzet ditampilkan terpisah: nilai pesanan yang diterima pada rentang itu, sudah dibayar atau belum, tanpa pesanan batal | Omzet dan uang masuk hampir selalu berbeda; menyamakannya membuat piutang terlihat seperti laba |
| Laporan omzet dan laba hanya untuk Owner, ditegakkan di server | Admin mendapat tab Uang yang isinya Pengeluaran, Piutang, dan Stok |
| Admin boleh mencatat pengeluaran dan pengembalian di cabangnya, dan hanya melihat serta mengoreksi pengeluarannya sendiri | Bawaan yang bisa diubah. Kasir perlu mencatat beli plastik tanpa menunggu Owner, tetapi tidak perlu tahu gaji orang lain |
| Pengeluaran tidak pernah dihapus | Koreksi menyimpan nilai lama dan baru, pembatalan wajib beralasan |
| Piutang dihitung per pesanan | Kelebihan bayar di satu pesanan tidak menutupi utang di pesanan lain |
| Pengeluaran baru bisa dicatat saat offline; mengoreksi, membatalkan, dan membuka laporan butuh sambungan | Beli plastik terjadi kapan saja, sedangkan laporan dari data setengah lengkap menyesatkan |
| Stok bahan terpisah dari pengeluaran | Pengeluaran adalah uang yang keluar. Stok adalah sisa barang (sabun, pewangi, tabung gas, plastik). Membeli sabun tetap dicatat sebagai pengeluaran, lalu jumlah barangnya masuk lewat Barang masuk, supaya tidak terhitung dua kali |
| Harga beli per satuan untuk nilai sisa dan HPP bahan | Harga terakhir disimpan di bahan. Barang masuk boleh mengisi harga baru. Pakai dan hitung ulang memakai harga yang berlaku saat itu, dan harga yang sudah tercatat tidak ditimpa. Nilai sisa = sisa × harga terakhir. HPP bahan = nilai yang dicatat dipakai pada rentang laporan. Hitung ulang tidak masuk HPP. Laba kas tidak berubah. Laba setelah HPP mengurangi pengeluaran selain belanja bahan, lalu mengurangi HPP, supaya uang belanja tidak terhitung dua kali. Harga 0 berarti belum diisi |
| Peringatan saat sisa sama atau di bawah batas bahan itu | Habis ikut terhitung. Bahan yang baru dibuat, atau yang dihentikan, tidak memunculkan peringatan |
| Stok tidak dihapus | Bahan yang tidak dipakai lagi dihentikan. Masuk, pakai, dan hitung ulang meninggalkan jejak |
| Satuan terkunci setelah ada gerakan | 5 liter tidak boleh berubah menjadi 5 tabung. Salah satuan diperbaiki dengan menghentikan bahan itu dan membuat yang baru |
| Semua staf cabang melihat stok yang sama, dan perubahannya butuh sambungan | Kasir dan kurir yang mengganti tabung perlu sisa yang sama. Dua perangkat yang putus bisa bentrok, tidak seperti catat pengeluaran baru |

## Akun pelanggan dan link

| Keputusan | Alasan |
| --- | --- |
| Aplikasi pelanggan punya alamat sendiri, `/c/`, dan cookie sendiri | Berkasnya kecil dan tidak memuat apa pun dari sisi toko. Owner bisa mencobanya tanpa keluar dari tokonya |
| Masuk dengan nomor HP dan PIN 6 angka. Akun hanya bisa aktif lewat link sekali pakai yang dikirim toko ke WhatsApp nomor itu | Tidak ada OTP berbayar, dan yang bisa mengaktifkan hanya pemegang nomornya. Lupa PIN memakai jalan yang sama |
| Link aktivasi berlaku 72 jam, sekali pakai. Link baru, nomor yang diganti, dan tombol "Batalkan link" mematikan yang lama | Link yang salah kirim bisa ditarik. Yang disimpan di database hanya sidik linknya |
| Link lacak berlaku 90 hari, atau 30 hari setelah pesanan selesai atau batal. Bisa dimatikan dan dibuat ulang | Pemegang link hanya melihat satu pesanan itu: tahap, isi, dan tagihan, tanpa alamat dan nomor HP |
| Kunci link 128 bit atau lebih dan ditaruh sesudah tanda `#` | Tidak bisa ditebak, dan tidak ikut tercatat di log server atau pembuat pratinjau WhatsApp. Tebakan yang salah tetap dibatasi |
| Sesi pelanggan berakhir setelah 30 hari tidak dipakai, paling lama 90 hari | HP-nya milik sendiri dan jarang dibuka. Ganti PIN, aktivasi ulang, dan "Tutup akun" mengeluarkan semua HP saat itu juga |
| Nomor yang diubah staf menutup akunnya sampai diaktifkan lagi | Nomor lama bisa saja sudah dipakai orang lain |
| Pelanggan tidak bisa mengubah nama dan nomornya sendiri | Nomor itu sekaligus nama masuknya. Toko yang memperbaruinya |
| Aplikasi pelanggan selalu mengambil data dari server; saat putus yang tampil hanya keadaan terakhir | Saldo dan promo tidak boleh dijanjikan tanpa server |

## Pesan online dan antar-jemput

| Keputusan | Alasan |
| --- | --- |
| Permintaan dari rumah bukan pesanan. Pesanan baru dibuat saat cuciannya ditimbang di toko | Berat dan harga pasti belum diketahui. Permintaan palsu tidak mengotori papan tahap dan laporan |
| Dua pintu: lewat akun, atau formulir umum tanpa akun. Keduanya bisa dimatikan sendiri-sendiri | Pelanggan baru tidak dipaksa punya akun. Staf diingatkan bahwa nomor dari formulir umum belum pasti benar |
| Batas permintaan: 3 yang masih terbuka per nomor, 10 per jam per alamat internet, 40 per jam per cabang, dan 60 yang belum ditanggapi per cabang. Akun: 20 per jam | Kiriman sampah berhenti sebelum menenggelamkan yang asli |
| Pelanggan bisa membatalkan sendiri selama kurir belum berangkat. Permintaan formulir umum hanya selama belum diterima toko | Sesudah itu ada orang yang sudah di jalan, jadi harus lewat toko |
| Empat rentang jam (08-11, 11-14, 14-17, 17-20), paling jauh 14 hari ke depan | Cukup untuk satu kurir. Belum ada batas jumlah jemputan per rentang |
| Ongkos per sekali jalan, terisi dari aturan dan bisa diubah per perjalanan. Yang batal atau belum disetujui tidak ditagih | Jarak rumah berbeda-beda. Jemputan gagal tidak ditagih; antaran gagal tetap ditagih sampai dibatalkan |
| Total yang dicocokkan dengan perangkat tidak memuat ongkos | Kurir bisa mengubah jadwal sambil kasir mengedit pesanan, tanpa keduanya saling menolak |
| Status kurir ikut antrean offline; menjadwalkan dan menyetujui butuh sambungan | Kurir sering di tempat tanpa sinyal, sedangkan jadwal dipakai bersama |
| Layar "Online & antar" dibuka dari ikon truk di atas (HP) atau menu samping (desktop) | Lima tab bawah sudah penuh di layar 360 px |
| Titik rumah (lintang dan bujur) disimpan di pelanggan dan disalin ke perjalanan hanya bila tulisan alamatnya sama. Link lacak tidak membawanya. Kurir membuka Google Maps ke titik itu, tanpa kunci berbayar. Staf yang mengganti tulisan alamat menghapus titiknya; alamat sekali jalan yang berbeda tidak menghapus titik rumah | Mencari tulisan alamat sering meleset dari rumah. Satu antar ke tempat lain tidak boleh mengirim kurir ke titik rumah |

## Saldo, paket, poin, dan promo

| Keputusan | Alasan |
| --- | --- |
| Setiap perubahan saldo, poin, dan kg paket adalah satu baris buku yang tidak pernah diubah atau dihapus | Asal setiap rupiah bisa ditelusuri. Database sendiri menolak saldo, poin, dan kg di bawah nol |
| Isi saldo dan penjualan paket dihitung sebagai uang masuk saat diterima. Membayar pesanan dari saldo tidak dihitung lagi | Sama dengan isi laci; uang yang sama tidak masuk laporan dua kali |
| Isi saldo boleh dicatat offline, tetapi baru bisa dipakai setelah sampai di server | Uangnya sudah diterima kasir. Memakainya di dua HP sekaligus tidak boleh terjadi |
| Yang terakhir memakai saldo, paket, atau kode yang habis masuk "Perlu dicek" dengan pilihan "tanpa paket" atau "tanpa promo" | Cuciannya tetap tercatat, kasir yang memutuskan |
| Paket hanya untuk layanan per kg dengan kecepatan reguler | Harga express berbeda; kg-nya tidak sebanding |
| Pesanan batal mengembalikan kg, promo, dan saldo. Paket yang habis masa berlakunya selama cucian dikerjakan diberi 14 hari lagi | Pelanggan tidak rugi karena pembatalan toko |
| Poin diberikan saat cucian diambil, dari uang yang benar-benar dibayar | Pesanan batal atau belum lunas tidak menghasilkan poin |
| Uang yang dikembalikan ikut menarik poinnya. Bila poinnya sudah ditukar, kekurangannya dipotong dari perolehan berikutnya | Poin tidak pernah minus, dan tidak bisa dipanen dengan bayar lalu minta kembali |
| Satu kode promo per pesanan, dihitung dari nilai setelah paket dan sebelum ongkos | Potongannya mudah dijelaskan. Kode yang sudah pernah dipakai tidak bisa diubah nilainya |
| Kuota promo dan batas per pelanggan dihitung dari pesanan yang tidak batal, dikunci di server | Dua kasir tidak bisa memakai kuota terakhir bersamaan |
| Tarik saldo dan tutup paket ditanyakan dua kali: isian, lalu konfirmasi | Uangnya keluar dan kg-nya hangus |

## Offline dan sinkronisasi

| Keputusan | Alasan |
| --- | --- |
| Setiap perubahan pesanan masuk antrean di perangkat dulu, juga saat tersambung | Satu jalur untuk dua keadaan, jadi putus di tengah kirim tidak punya cerita sendiri |
| Antrean dikirim berurutan. ID perubahan dipakai sebagai ID di server | Kiriman ulang karena jawaban hilang atau aplikasi ditutup tidak membuat pesanan atau uang ganda |
| Pesanan offline memakai kode sementara empat huruf/angka (misalnya JFQ9), lalu nomor tag dari server | Nomor tidak bisa dijanjikan tanpa server. Kode itu tertulis "sementara" di layar, nota, cetakan, dan teks WhatsApp, lalu tetap terlihat di pesanan supaya tag kertasnya bisa dicocokkan |
| Yang ditolak server masuk daftar "Perlu dicek" dengan dua versi dan pilihan yang jelas | Tidak ada perubahan yang hilang diam-diam. Uang yang sudah diterima selalu bisa dicatat, atau dilepas dengan jejak |
| Sambungan yang kembali saat putaran kirim masih berjalan langsung memicu satu putaran lagi | Tanpa itu antreannya menunggu sampai 15 detik berikutnya |
| Ubahan rincian hanya bentrok dengan ubahan rincian lain (`editRev`), bukan dengan tahap atau pembayaran | Dua orang yang mengerjakan hal berbeda pada satu pesanan tidak perlu ditanyai |
| Harga yang pernah berlaku diterima untuk pesanan offline (`ServicePrice`) | Pelanggan sudah diberi harga itu. Harga karangan tetap ditolak |
| Jam kejadian = jam server dikurangi lama menunggu, dijepit paling lama 45 hari dan tidak sebelum perangkat itu terakhir bertemu server | Jam HP yang salah tidak merusak laporan. Yang dijepit ditandai "jam perangkat meragukan" di jejaknya |
| Antrean milik orang yang membuatnya. Orang lain hanya bisa mengirimkannya dengan sengaja, dan kedua nama tercatat | Pekerjaan Dedi tidak tercatat sebagai pekerjaan Sari |
| Sesi habis, keluar, atau akun dinonaktifkan tidak menghapus antrean; salinan data pelanggan dihapus | Keluar dengan antrean lewat peringatan dulu. Akun yang dinonaktifkan tidak bisa membaca data toko lagi, tetapi uang yang belum terkirim tetap terlihat di perangkat itu |
| Salinan di perangkat dibatasi: pesanan berjalan, yang selesai 3 hari terakhir, dan pelanggan yang memesan dalam 180 hari (paling banyak 1.000) | Cukup untuk melayani tanpa sambungan, tanpa memindahkan seluruh buku pelanggan ke setiap HP |
| Data di perangkat tidak dienkripsi | Kuncinya harus ikut tersimpan di perangkat yang sama, jadi tidak menambah pengaman. Pengamannya kunci layar HP, keluar dari aplikasi, dan batas 7 hari |
| Dua tab dijaga lewat satu baris sewa di IndexedDB, bukan Web Locks. Pemegang sewa yang tidak menjawab sapaan (`BroadcastChannel`) dianggap sudah tertutup | Aplikasi yang ditutup di tengah kiriman tidak menahan antrean saat dibuka lagi. Web Locks tidak ada di alamat http biasa. `storage.persist` juga hanya diminta bila tersedia |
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
| Nota lewat GoWA hanya sesudah tindakan staf. Satu slot khusus toko, dengan kode atau QR dari server | GoWA menyimpan sesi. Kredensial tetap di server. Status terkirim berarti gateway menerima permintaan, tanpa jaminan pesan sudah dibaca |
| Bila ada sisa tagihan dan QRIS, nota menjadi keterangan gambar QR dinamis. Dari HP sendiri aplikasi hanya membuka chat | wa.me hanya menerima teks. Tautan bayar memakai kunci dan masa berlaku lacak, lalu menghitung sisa terbaru ketika dibuka. Catatan jalur HP hanya menyebut chat dibuka |
| Foto QRIS dibaca di HP dan diperiksa lagi sebagai QRIS statis di server. Perubahan hanya untuk Owner yang sudah mengganti PIN contoh | Foto tidak perlu disimpan. Nama penerima harus dicek sebelum digunakan. Mengganti QRIS aktif perlu konfirmasi tambahan |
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
| Empat menu di HP dengan tombol Pesanan di tengah; Pengaturan pindah ke huruf nama di pojok atas | Pesanan baru yang paling sering ditekan, Pengaturan yang paling jarang. Uang di Hari Ini dan laporan hanya muncul untuk Owner; Admin melihat pekerjaan dan piutang |
| Stiker lunas dan nomor tag disimpan per toko di server, bukan per HP | Kartu, nota, dan halaman pelanggan harus sama di semua perangkat. Hanya Owner yang mengubahnya, dan tiap layar mengirim satu pilihan supaya tidak menimpa yang lain |
| Mematikan nomor tag hanya menyembunyikannya | Nomornya tetap keluar dan tercatat, jadi cucian lama tetap punya nomor saat dinyalakan lagi. Pesanan yang belum terkirim ditandai "Belum kirim", bukan kode sementara |
| Pesanan QRIS menampilkan QR setelah tersimpan, dan baru lunas saat kasir menekan "Uang sudah masuk" | Aplikasi tidak tahu uang masuk atau tidak. QR yang tampil belum dicatat sebagai pembayaran |
| Bila saldo tidak cukup, sisanya dibayar nanti | Satu pesanan menyimpan satu cara bayar di awal. Tunai atau QRIS untuk sisanya dicatat dari Detail |
| Isian yang belum disimpan ditahan dengan pertanyaan saat pindah halaman | Pesanan setengah jadi tidak hilang karena salah tekan |
| Tata letak tablet mendatar dipakai di 960 sampai 1365 px, dan hanya ditulis di `lib/layout.ts` | HP besar yang diputar paling lebar 956 px, laptop kecil mulai 1366 px. Dengan batas ini HP, tablet tegak, dan desktop tidak ikut berubah |
| Enam tahap di tablet mendatar: dua baris berisi tiga kolom, dengan deretan jumlah yang menempel di atas | Enam kolom sejajar di 1024 px hanya sekitar 120 px per kolom, jadi nama dan harga pecah. Geser samping menyembunyikan tahap terakhir. Dua baris menjaga lebar kartu sama dengan mode Ringkas, dan tahap di baris bawah dicapai sekali ketuk |
| Bahasa, PIN, dan Pasang aplikasi punya alamat sendiri di Pengaturan | Panel kanan butuh satu halaman per pilihan. Di lebar lain ketiganya tetap di daftar Pengaturan seperti semula |
| Menyimpan di Pengaturan tablet mendatar tidak menutup rinciannya | Daftarnya sudah terlihat di sebelah kiri, jadi kembali ke daftar tidak ada gunanya |
| Cara bayar tetap terlihat saat "Bayar nanti" dipilih | Memilih QRIS di situ membuat QRIS ikut di nota. Kalau barisnya disembunyikan, pilihan itu hilang |
| Jam selesai di ringkasan pesanan hanya dibaca | Server menghitungnya dari lama pengerjaan layanan. Baris "Jadwal selesai" yang bisa diubah di mockup menunggu dukungan server |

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
