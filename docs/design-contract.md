# Design Contract: Tag Klaim

**Pemakai:** kasir, petugas cuci, dan kurir di HP, satu tangan, sambil melayani. Owner juga memakai desktop.
Pelanggan memakai aplikasinya sendiri di HP mereka.
**Tugas utama:** terima pesanan cepat, lihat yang jatuh tempo, geser tahap, terima bayar.

**Ciri khas:** tiap pesanan adalah kartu sobekan tag: pangkal bernomor di kiri, garis sobek, dua takik, dan harga di
kanan bawah. Yang sudah lunas mendapat stiker di pojok kanan atas.

Papan desainnya digambar di lebar 390 px dan diperiksa di 360 px. Isi di papan hanya contoh.

| Unsur | Keputusan |
| --- | --- |
| Latar | putih hangat `#fbf7ef`, kertas `#fffdf8`, tinta `#221d2e` |
| Aksi utama | ungu tinta stempel `#5b3fbf` |
| Tahap | warna hanya untuk arti: hijau = siap diambil, abu = sudah diambil, tahap lain netral. Merah untuk terlambat. Nama tahap selalu ditulis |
| Tahap ringkas | bawaan: Masuk, Siap, Diambil. Toko yang membagi kerja per bagian memilih Detail (enam tahap) di Pengaturan |
| Huruf | satu huruf sans (Figtree, dipasang lokal agar jalan offline); hanya angka keputusan yang besar |
| Tata letak HP | satu kolom. Bilah bawah berisi Hari Ini, Lacak, tombol bulat Pesanan, Pelanggan, dan Uang; Pengaturan dibuka dari huruf nama di pojok atas. Layar yang butuh keputusan memakai satu tombol utama yang menempel di bawah. Target sentuh minimal 48 px |
| Tablet (700 px ke atas) | menu pindah ke samping (ikon bertulisan), papan tahap jadi kolom tanpa geser samping, daftar kartu dua kolom |
| Desktop (1100 px ke atas) | sidebar 232 px, papan satu kolom per tahap. Detail pesanan, pelanggan, dan pesanan baru dua kolom: yang dikerjakan di kiri, pendukung di kanan |
| Satu layar | satu keputusan dan satu tombol utama; baris bernilai nol disembunyikan; rincian dibuka kalau diminta |
| Langkah berikutnya | setiap aksi memberi tahu hasilnya dan apa sesudahnya; yang berhubungan saling tersambung (barang masuk berharga menawarkan catatan pengeluaran) |
| Kartu pesanan | kiri nomor tag; tengah nama, isi, tenggat; kanan bawah harga, yang selalu terlihat. Bila nomor tag dimatikan, kiri berisi lama terlambat, jam hari ini, hari selesai, atau lama siapnya |
| Stiker lunas | lima pilihan per toko: Tidur di baju (bawaan), Peluk cucian, Melambai, Stempel bulat, Tulisan. Pojok kanan atas kartu, tidak pernah menutupi harga. Gambarnya bertulisan LUNAS di kedua bahasa sampai versi Inggrisnya ada |
| Nomor tag | pilihan per toko. Dimatikan = hilang dari kartu, judul, nota, pesan, dan halaman pelanggan; nomornya tetap dicatat, jadi bisa dinyalakan lagi |
| Pesanan Baru | di HP tiga langkah: Pelanggan, Cucian, Bayar. Di 700 px ke atas dan saat mengubah pesanan, satu halaman. Setelah disimpan ada satu layar dengan nomor tag besar, foto, dan kirim nota |
| Siapkan toko (papan 13) | kartu kemajuan di Hari Ini untuk Owner, roda gigi pada profil, petunjuk sekali setelah langkah selesai. Langkah WhatsApp hanya bila gateway dikonfigurasi |
| QRIS dan WhatsApp | foto QRIS dengan pratinjau penerima, tanpa kolom kode. WhatsApp mengutamakan kode satu HP, QR sebagai alternatif. Ganti QRIS aktif atau putuskan nomor lewat konfirmasi dengan fokus Batal |
| Kirim Nota | pratinjau pesan dan gambar QR untuk WhatsApp toko, tombol kirim di bawah. Jalur HP hanya membawa teks dan tautan bayar bila tersedia |
| Isi cucian | Baju, Celana, Pakaian dalam, Lain-lain (bercatatan); minus/plus atau diketik, total potong selalu tampil, opsional, tidak mengubah harga |
| Status sambungan | pita tipis di atas layar, hanya muncul bila perlu: tanpa sambungan, menunggu dikirim (jumlahnya), atau perlu dicek (merah). Diketuk = layar Sinkronisasi |
| Kode sementara | pesanan offline memakai empat huruf/angka di tempat nomor tag, selalu dengan kata "sementara" |
| Perlu dicek | satu kartu per perubahan: "Dari perangkat ini" di kiri, "Di server sekarang" di kanan, lalu pilihan. Pilihan yang membuang sesuatu berwarna merah dan bertanya dulu |
| Uang | tiga subtab: Laporan (Owner), Pengeluaran, Piutang. Laba satu-satunya angka besar; rumus, omzet, dan saldo dibuka kalau perlu |
| Hari Ini | judulnya jawaban, bukan nama layar: "N cucian terlambat", atau "N harus beres hari ini" bila tidak ada yang terlambat. Di bawahnya kotak merah Terlambat dan empat hari ke depan; diketuk = daftar berganti. Setelah itu permintaan baru, kartu pesanan, lalu yang perlu diurus. Ringkasan uang hanya untuk Owner |
| Foto | kotak kecil di Detail, di layar tersimpan, dan di Pesanan Baru, diketuk menjadi besar |
| Cetak | 58 atau 80 mm, hitam putih, nomor tag paling besar, selebar kertas tanpa terpotong |
| Pasang aplikasi | kartu di Pengaturan; bila browser tidak mengizinkan, kartunya menjelaskan sebabnya |
| Kolom uang | pemisah ribuan saat mengetik, awalan Rp: Rp34.000 (Indonesia), Rp34,000 (Inggris) |
| Online & antar | dua subtab: Permintaan dan Antar-jemput. Di HP dibuka dari baris permintaan dan baris antar-jemput di Hari Ini, di layar lebar dari menu samping |
| Kartu kurir | nama, jam, dan uang yang harus ditagih, lalu alamat. Peta dan Chat berdampingan dengan satu tombol besar untuk langkah berikutnya. Selama di jalan, tugasnya punya layar sendiri |
| Saldo dan paket | satu kartu di halaman pelanggan: saldo dan poin besar, paket sebagai batang sisa kg, buku saldo di bawahnya |
| Aplikasi pelanggan | empat menu di bawah (Beranda, Pesan, Saldo, Akun). Cucian yang berjalan tampil sebagai kartu berwarna dengan satu kalimat keadaan; perjalanannya digambar sebagai titik tahap yang bersambung |
| Halaman lacak | satu kolom tanpa login: keadaan cucian paling atas, lalu perjalanan, antar-jemput, dan nota |
| Bahasa pelanggan | kata yang dipakai pemilik cucian ("Sedang dicuci"), bukan istilah toko ("Tahap Cuci") |
| Setup awal | enam langkah dengan garis kemajuan di atas; tombol Lanjut tetap di bawah, panah kembali di kiri atas |
| Bahasa | pilihan ID / EN di layar awal, login, setup, dan Pengaturan; tata letak harus muat untuk teks Inggris yang lebih panjang |
| Ilustrasi | hanya di halaman depan, tur, dan keadaan kosong, di dalam lingkaran ungu muda. WebP, alt kosong karena maknanya sudah ada di teks. Ikon aplikasi satu keluarga: gambar asli untuk "any", versi 72% di atas ungu `#5831b8` untuk "maskable" |
| Gerak | pendek dan sekali jalan: kartu masuk berurutan, stiker dan cap menempel, titik PIN membesar, motor kurir melintas. Tidak pernah melebarkan halaman, dan mati bila `prefers-reduced-motion` |
| Aman | aksi berbahaya dan isian yang belum disimpan lewat modal, fokus awal di Batal, Esc menutup. Bila yang ditanyakan sendiri sebuah pembatalan, tombol amannya "Tidak jadi". Isian yang mengeluarkan uang atau menghanguskan paket bertanya sekali lagi sebelum disimpan; tema terang saja |
| Tombol berikon | ikon SVG + tooltip saat hover dan fokus keyboard + nama yang terbaca pembaca layar |

**Rujukan (ide saja, tidak menyalin tampilan):** Airi (tombol plus/minus dan total berjalan), Resik Wash
(daftar per tahap), Kova (kasir HP dan desktop), TheMissC (tag bernomor), Ticket receipt (nota bersobek).
