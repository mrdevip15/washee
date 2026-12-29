# Design Contract: Tag Klaim

**Pemakai:** kasir, petugas cuci, dan kurir di HP, satu tangan, sambil melayani. Owner juga memakai desktop.
Pelanggan memakai aplikasinya sendiri di HP mereka.
**Tugas utama:** terima pesanan cepat, lihat yang jatuh tempo, geser tahap, terima bayar.

**Ciri khas:** tiap pesanan adalah tag klaim kertas: nomor besar, lubang tali, garis sobek.

| Unsur | Keputusan |
| --- | --- |
| Latar | putih hangat `#fbf7ef`, kertas `#fffdf8`, tinta `#221d2e` |
| Aksi utama | ungu tinta stempel `#5b3fbf` |
| Tahap | warna hanya untuk arti: hijau = siap diambil, abu = sudah diambil, tahap lain netral. Merah untuk terlambat. Nama tahap selalu ditulis |
| Tahap ringkas | bawaan: Masuk, Siap, Diambil. Toko yang membagi kerja per bagian memilih Detail (enam tahap) di Pengaturan |
| Huruf | satu huruf sans (Figtree, dipasang lokal agar jalan offline); hanya angka keputusan yang besar |
| Tata letak HP | satu kolom, tombol "Pesanan Baru" dan lima menu (Hari Ini, Lacak, Pelanggan, Uang, Pengaturan) tetap di bawah, target sentuh minimal 48 px |
| Tablet (700 px ke atas) | menu pindah ke samping (ikon bertulisan), papan tahap jadi kolom tanpa geser samping, daftar kartu dua kolom |
| Desktop (1100 px ke atas) | sidebar 232 px, papan satu kolom per tahap. Detail pesanan, pelanggan, dan pesanan baru dua kolom: yang dikerjakan di kiri, pendukung di kanan |
| Satu layar | satu tombol utama; baris bernilai nol disembunyikan; rincian dibuka kalau diminta |
| Langkah berikutnya | setiap aksi memberi tahu hasilnya dan apa sesudahnya; yang berhubungan saling tersambung (barang masuk berharga menawarkan catatan pengeluaran) |
| Kirim Nota | satu tombol di Detail; pratinjau nota kertas dan teks WhatsApp memakai isi yang sama, tombol "Kirim ke WhatsApp" tetap terlihat di bawah |
| Isi cucian | Baju, Celana, Pakaian dalam, Lain-lain (bercatatan); minus/plus atau diketik, total potong selalu tampil, opsional, tidak mengubah harga |
| Status sambungan | pita tipis di atas layar, hanya muncul bila perlu: tanpa sambungan, menunggu dikirim (jumlahnya), atau perlu dicek (merah). Diketuk = layar Sinkronisasi |
| Kode sementara | pesanan offline memakai empat huruf/angka di tempat nomor tag, selalu dengan kata "sementara" |
| Perlu dicek | satu kartu per perubahan: "Dari perangkat ini" di kiri, "Di server sekarang" di kanan, lalu pilihan. Pilihan yang membuang sesuatu berwarna merah dan bertanya dulu |
| Uang | tiga subtab: Laporan (Owner), Pengeluaran, Piutang. Laba satu-satunya angka besar; rumus, omzet, dan saldo dibuka kalau perlu |
| Hari Ini | urutan baca: yang menunggu dijawab, paling terlambat, siap diambil, lalu uang dan stok di samping. Tiap antrean empat kartu, sisanya dibuka. Kartunya tidak mengulang judul dan tidak menulis "Lunas". Ringkasan uang hanya untuk Owner |
| Foto | kotak kecil di Detail dan Pesanan Baru, diketuk menjadi besar |
| Cetak | 58 atau 80 mm, hitam putih, nomor tag paling besar, selebar kertas tanpa terpotong |
| Pasang aplikasi | kartu di Pengaturan; bila browser tidak mengizinkan, kartunya menjelaskan sebabnya |
| Kolom uang | pemisah ribuan saat mengetik, awalan Rp: Rp34.000 (Indonesia), Rp34,000 (Inggris) |
| Online & antar | dua subtab: Permintaan dan Antar-jemput. Di HP dibuka dari tombol "Online" berangka di pojok atas, di layar lebar dari menu samping |
| Kartu kurir | jam paling tebal, lalu nama, alamat, dan uang yang harus ditagih. Chat dan Peta berdampingan, satu tombol besar untuk langkah berikutnya |
| Saldo dan paket | satu kartu di halaman pelanggan: saldo dan poin besar, paket sebagai batang sisa kg, buku saldo di bawahnya |
| Aplikasi pelanggan | empat menu di bawah (Beranda, Pesan, Saldo, Akun). Pesanan memakai tag yang sama dengan yang ditempel di tas cuciannya; perjalanannya digambar sebagai tali dengan simpul berwarna tahap |
| Halaman lacak | satu kolom tanpa login: keadaan cucian paling atas, lalu perjalanan, antar-jemput, dan nota |
| Bahasa pelanggan | kata yang dipakai pemilik cucian ("Sedang dicuci"), bukan istilah toko ("Tahap Cuci") |
| Setup awal | enam langkah, tiap langkah digambar sebagai tag klaim bernomor; tombol Kembali dan Lanjut tetap di bawah |
| Bahasa | pilihan ID / EN di layar awal, login, setup, dan Pengaturan; tata letak harus muat untuk teks Inggris yang lebih panjang |
| Ilustrasi | hanya di layar awal, tur, dan keadaan kosong. Gambar mengisi kartu kertas sampai tepi, WebP, alt kosong karena maknanya sudah ada di teks. Ikon aplikasi satu keluarga: gambar asli untuk "any", versi 72% di atas ungu `#5831b8` untuk "maskable" |
| Gerak | hanya cap "SIAP"; mati bila `prefers-reduced-motion` |
| Aman | aksi berbahaya dan isian yang belum disimpan lewat modal, fokus awal di Batal, Esc menutup. Bila yang ditanyakan sendiri sebuah pembatalan, tombol amannya "Tidak jadi". Isian yang mengeluarkan uang atau menghanguskan paket bertanya sekali lagi sebelum disimpan; tema terang saja |
| Tombol berikon | ikon SVG + tooltip saat hover dan fokus keyboard + nama yang terbaca pembaca layar |

**Rujukan (ide saja, tidak menyalin tampilan):** Airi (tombol plus/minus dan total berjalan), Resik Wash
(daftar per tahap), Kova (kasir HP dan desktop), TheMissC (tag bernomor), Ticket receipt (nota bersobek).
