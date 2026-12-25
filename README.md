# Tag Laundry (preview UI)

Prototipe clickable, hanya frontend, semua data contoh fiktif.

```powershell
npm install
npm run dev        # http://127.0.0.1:5390
npm run build      # typecheck + build + service worker

# Untuk dicoba di HP satu WiFi (ganti IP sesuai PC), setelah build:
npx vite preview --host 192.168.1.8 --port 5391 --strictPort
```

PIN contoh: Sari (Owner) 1111, Dedi (Admin kasir) 2222, Yoga (Admin kurir) 3333.

Belum ada: backend, Dexie/sinkron, laporan, pengeluaran, kelola harga, printer, QRIS asli.
Kirim Nota hanya membuka WhatsApp (wa.me) dengan teks terisi; staf sendiri yang menekan kirim.
Data preview disimpan di sessionStorage dan hilang saat tab ditutup.
