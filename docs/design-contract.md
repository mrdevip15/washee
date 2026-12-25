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
| Tata letak HP | satu kolom, tombol "Pesanan Baru" tetap di bawah, target sentuh minimal 48 px |
| Desktop (≥900 px) | sidebar 232 px, papan satu kolom per tahap |
| Kirim Nota | satu tombol di Detail; pratinjau nota kertas dan teks WhatsApp memakai isi yang sama, tombol "Kirim ke WhatsApp" tetap terlihat di bawah |
| Isi cucian | Baju, Celana, Pakaian dalam, Lain-lain (bercatatan); minus/plus atau diketik, total potong selalu tampil, opsional, tidak mengubah harga |
| Kolom uang | titik ribuan saat mengetik (34.000), awalan Rp |
| Gerak | hanya cap "SIAP"; mati bila `prefers-reduced-motion` |
| Aman | aksi berbahaya lewat modal, fokus awal di Batal; tema terang saja |

**Rujukan (ide saja, tidak menyalin tampilan):** Airi (tombol plus/minus dan total berjalan), Resik Wash
(daftar per tahap), Kova (kasir HP dan desktop), TheMissC (tag bernomor), Ticket receipt (nota bersobek).
