-- Tampilan kartu pesanan per toko: stiker lunas dan nomor tag. Toko lama langsung mendapat nilai bawaannya.
CREATE TYPE "PaidSticker" AS ENUM ('sleep', 'hug', 'wave', 'stamp', 'text');
ALTER TABLE "Shop" ADD COLUMN "tagNumbers" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Shop" ADD COLUMN "paidSticker" "PaidSticker" NOT NULL DEFAULT 'sleep';
