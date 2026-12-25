# Design Contract: Tag Klaim

**Pemakai:** kasir dan petugas cuci di HP, satu tangan, sambil melayani. Owner juga memakai desktop.
**Tugas utama:** terima pesanan cepat, lihat yang jatuh tempo, geser tahap, terima bayar.

**Ciri khas:** tiap pesanan adalah tag klaim kertas: nomor besar, lubang tali, garis sobek, warna tahap.

| Unsur | Keputusan |
| --- | --- |
| Latar | putih hangat `#fbf7ef`, kertas `#fffdf8`, tinta `#221d2e` |
| Aksi utama | ungu tinta stempel `#5b3fbf` |
| Tahap | kuning, pink, salmon, lemon, hijau, abu. Selalu disertai nama tahap |
| Huruf | Barlow Condensed (nomor, judul, uang), Figtree (teks), dipasang lokal agar jalan offline |
| Tata letak HP | satu kolom, tombol "Pesanan Baru" dan tiga menu (Hari Ini, Papan Tahap, Pengaturan) tetap di bawah, target sentuh minimal 48 px |
| Desktop (≥900 px) | sidebar 232 px, papan satu kolom per tahap |
| Kirim Nota | satu tombol di Detail; pratinjau nota kertas dan teks WhatsApp memakai isi yang sama, tombol "Kirim ke WhatsApp" tetap terlihat di bawah |
| Isi cucian | Baju, Celana, Pakaian dalam, Lain-lain (bercatatan); minus/plus atau diketik, total potong selalu tampil, opsional, tidak mengubah harga |
| Kolom uang | pemisah ribuan saat mengetik, awalan Rp: Rp34.000 (Indonesia), Rp34,000 (Inggris) |
| Setup awal | enam langkah, tiap langkah digambar sebagai tag klaim bernomor; tombol Kembali dan Lanjut tetap di bawah |
| Bahasa | pilihan ID / EN di layar awal, login, setup, dan Pengaturan; tata letak harus muat untuk teks Inggris yang lebih panjang |
| Ilustrasi | hanya di layar awal, tur, dan keadaan kosong. Gambar mengisi kartu kertas sampai tepi, WebP, alt kosong karena maknanya sudah ada di teks. Ikon aplikasi satu keluarga: gambar asli untuk "any", versi 72% di atas ungu `#5831b8` untuk "maskable" |
| Gerak | hanya cap "SIAP"; mati bila `prefers-reduced-motion` |
| Aman | aksi berbahaya dan isian yang belum disimpan lewat modal, fokus awal di Batal, Esc menutup; tema terang saja |
| Tombol berikon | ikon SVG + tooltip saat hover dan fokus keyboard + nama yang terbaca pembaca layar |

**Rujukan (ide saja, tidak menyalin tampilan):** Airi (tombol plus/minus dan total berjalan), Resik Wash
(daftar per tahap), Kova (kasir HP dan desktop), TheMissC (tag bernomor), Ticket receipt (nota bersobek).
