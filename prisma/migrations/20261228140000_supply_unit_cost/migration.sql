-- Harga beli per satuan. Uang belanja tetap di pengeluaran; kolom ini hanya untuk nilai barang dan HPP.
ALTER TABLE "Supply" ADD COLUMN "unitCost" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "SupplyMove" ADD COLUMN "unitCost" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Supply" ADD CONSTRAINT "Supply_unitCost" CHECK ("unitCost" >= 0 AND "unitCost" <= 100000000);

ALTER TABLE "SupplyMove" ADD CONSTRAINT "SupplyMove_unitCost" CHECK ("unitCost" >= 0 AND "unitCost" <= 100000000);

CREATE INDEX "SupplyMove_branchId_at_idx" ON "SupplyMove"("branchId", "at");
