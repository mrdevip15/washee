# Uji di HP sungguhan

Pesanan, foto, dan nota sudah bisa dicoba dari HP lewat alamat WiFi PC (`http://192.168.1.8:5391`). Dua hal **tidak**
bisa dari alamat itu: memasang aplikasi, dan membukanya saat server mati. Browser hanya mengizinkan keduanya di alamat
https atau di `localhost` ([MDN: Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)).
Selama halamannya masih terbuka, perubahan tetap tersimpan dan terkirim saat tersambung lagi.

Belum ada satu pun pilihan di bawah yang diaktifkan. Dokumen resminya dibaca pada 26 Desember 2026.

| Pilihan | Cocok untuk | Untung | Rugi |
| --- | --- | --- | --- |
| 1. Kabel USB, Android | Uji pertama | Tidak membuka apa pun ke jaringan, tidak memasang sertifikat, gratis | Hanya Chrome di Android. PC dan kabel harus tersambung, jadi "offline" diuji dengan mencabut kabel |
| 2. Alamat uji (staging) ber-https | Uji staf dan semua jenis HP | Sama persis dengan pemakaian nanti, termasuk iPhone | Butuh domain dan server, dan alamatnya terbuka di internet. Bagian dari Milestone 5 |
| 3. Tailscale Serve | Uji di luar toko sebelum ada server | https resmi, hanya perangkat di jaringan Tailscale sendiri yang bisa membuka | Setiap HP memasang Tailscale. Nama PC dan nama jaringannya tercatat di daftar sertifikat publik |
| 4. Sertifikat buatan sendiri (mkcert) | Hanya bila tiga di atas tidak bisa | Jalan di WiFi sendiri tanpa internet | Setiap HP harus mempercayai sertifikat buatan PC ini. Siapa pun yang mendapat kunci induknya bisa menyadap HP itu |

**Saran:** pilihan 1 sekarang, pilihan 2 saat Milestone 5.

## 1. Kabel USB (Android)

1. Di HP: buka Opsi pengembang, nyalakan USB debugging.
2. Sambungkan kabel ke PC, setujui pertanyaan di HP.
3. Di Chrome PC: buka `chrome://inspect#devices`, centang "Discover USB devices", tekan "Port forwarding", isi port
   `5390` dan alamat `127.0.0.1:5390` (demo: `5392` dan `127.0.0.1:5392`), lalu centang "Enable port forwarding".
4. Di Chrome HP: buka `http://localhost:5390`. Kartu "Pasang di perangkat ini" ada di Pengaturan.

Bila HP tidak muncul, pasang driver USB dari pembuat HP. Sumber:
[remote debugging](https://developer.chrome.com/docs/devtools/remote-debugging),
[port forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server).

## 2. Alamat uji ber-https

Server yang sama dijalankan dengan `APP_MODE=production` di belakang proxy https. Setelannya ada di `.env.example`;
paket deploy dan cadangannya dikerjakan di Milestone 5.

## 3. Tailscale Serve

Butuh MagicDNS dan "HTTPS Certificates" diaktifkan di akun Tailscale. Jangan tertukar dengan Funnel: Serve hanya untuk
jaringan sendiri, Funnel membukanya ke seluruh internet. Sebelum mengaktifkan, periksa bahwa nama PC tidak memuat hal
pribadi, karena namanya menjadi publik. Alamat `https://...ts.net` juga harus ditambahkan ke `APP_ORIGINS`. Sumber:
[HTTPS](https://tailscale.com/kb/1153/enabling-https), [Serve](https://tailscale.com/kb/1312/serve).

## 4. Sertifikat buatan sendiri

mkcert membuat sertifikat induk di PC, lalu sertifikat induk itu dipasang di setiap HP. Di iPhone harus dipercaya lagi lewat
Settings > General > About > Certificate Trust Settings. Berkas `rootCA-key.pem` tidak boleh keluar dari PC. Sumber:
[mkcert](https://github.com/FiloSottile/mkcert), [Apple](https://support.apple.com/en-us/102390).

## Yang dicoba di HP

1. Pasang aplikasi dari Pengaturan, tutup, buka dari ikonnya.
2. Matikan sambungan, buat pesanan dengan foto dari kamera, terima pembayaran, tutup aplikasi, buka lagi.
3. Sambungkan lagi: nomor tag keluar, dan pesanannya hanya satu.
4. Buka chat WhatsApp dari cucian yang siap, periksa teksnya, lalu kembali tanpa mengirim.
5. Cetak satu nota ke printer struk, bila ada.
6. Sebagai kurir: tandai berangkat dan selesai saat sambungan mati, lalu pastikan terkirim setelah tersambung.
7. Sebagai pelanggan di demo (`/c/`): masuk, minta dijemput, dan buka link lacak dari HP lain di WiFi yang sama.
8. Sebagai Owner: ganti stiker lunas dan matikan nomor tag di Pengaturan, lalu lihat HP kasir ikut berubah dalam 15 detik.
