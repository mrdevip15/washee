-- QRIS statis toko. Nominal pesanan ditambahkan saat QR ditampilkan, bukan disimpan di sini.
ALTER TABLE "Shop" ADD COLUMN "qrisStatic" VARCHAR(512) NOT NULL DEFAULT '';
