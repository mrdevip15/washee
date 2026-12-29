-- Tahap ringkas jadi bawaan; enam tahap dipilih per toko.
ALTER TABLE "Shop" ADD COLUMN "detailStages" BOOLEAN NOT NULL DEFAULT false;
