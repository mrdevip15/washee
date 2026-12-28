-- Stok bahan. Hanya menambah tabel; pengeluaran uang tidak berubah.
CREATE TYPE "SupplyUnit" AS ENUM ('liter', 'kg', 'bottle', 'cylinder', 'pack', 'piece');

CREATE TYPE "SupplyMoveKind" AS ENUM ('in', 'out', 'count');

CREATE TABLE "Supply" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "unit" "SupplyUnit" NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "lowAt" INTEGER NOT NULL DEFAULT 0,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdDigest" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Supply_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupplyMove" (
    "id" UUID NOT NULL,
    "supplyId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "kind" "SupplyMoveKind" NOT NULL,
    "qty" INTEGER NOT NULL,
    "delta" INTEGER NOT NULL,
    "onHandAfter" INTEGER NOT NULL,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "accountId" UUID NOT NULL,
    "madeById" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockDoubt" BOOLEAN NOT NULL DEFAULT false,
    "createdDigest" CHAR(64) NOT NULL,

    CONSTRAINT "SupplyMove_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Supply_branchId_active_idx" ON "Supply"("branchId", "active");

CREATE INDEX "SupplyMove_supplyId_at_idx" ON "SupplyMove"("supplyId", "at");

ALTER TABLE "Supply" ADD CONSTRAINT "Supply_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SupplyMove" ADD CONSTRAINT "SupplyMove_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "Supply"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SupplyMove" ADD CONSTRAINT "SupplyMove_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SupplyMove" ADD CONSTRAINT "SupplyMove_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Supply" ADD CONSTRAINT "Supply_amounts" CHECK ("onHand" >= 0 AND "onHand" <= 10000000 AND "lowAt" >= 0 AND "lowAt" <= 10000000);

ALTER TABLE "SupplyMove" ADD CONSTRAINT "SupplyMove_amounts" CHECK ("qty" >= 0 AND "qty" <= 10000000 AND "onHandAfter" >= 0 AND "onHandAfter" <= 10000000);
