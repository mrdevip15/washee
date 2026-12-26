-- Milestone 2. Hanya menambah: tidak ada tabel, kolom, atau baris lama yang dihapus.
-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('supplies', 'utilities', 'salary', 'rent', 'maintenance', 'transport', 'other');

-- CreateEnum
CREATE TYPE "ExpenseEventKind" AS ENUM ('created', 'edited', 'voided');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EventKind" ADD VALUE 'refunded';
ALTER TYPE "EventKind" ADD VALUE 'photo_added';
ALTER TYPE "EventKind" ADD VALUE 'photo_removed';
ALTER TYPE "EventKind" ADD VALUE 'contacted';
ALTER TYPE "EventKind" ADD VALUE 'money_dropped';

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "lastOrderAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "editRev" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "OrderEvent" ADD COLUMN     "clockDoubt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "madeById" UUID,
ADD COLUMN     "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "ServicePrice" (
    "id" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "sinceRev" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "nameEn" VARCHAR(60) NOT NULL DEFAULT '',
    "unit" "Unit" NOT NULL,
    "priceRegular" INTEGER NOT NULL,
    "hoursRegular" INTEGER NOT NULL,
    "priceExpress" INTEGER,
    "hoursExpress" INTEGER,
    "active" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServicePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "method" "PayMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" VARCHAR(200) NOT NULL DEFAULT '',
    "accountId" UUID NOT NULL,
    "refundedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "accountId" UUID NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "method" "PayMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "spentAt" TIMESTAMPTZ(3) NOT NULL,
    "accountId" UUID NOT NULL,
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" VARCHAR(200) NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdDigest" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseEvent" (
    "id" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "kind" "ExpenseEventKind" NOT NULL,
    "data" JSONB NOT NULL,
    "accountId" UUID NOT NULL,
    "madeById" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockDoubt" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ExpenseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServicePrice_serviceId_sinceRev_key" ON "ServicePrice"("serviceId", "sinceRev");

-- CreateIndex
CREATE INDEX "Refund_orderId_idx" ON "Refund"("orderId");

-- CreateIndex
CREATE INDEX "Refund_refundedAt_idx" ON "Refund"("refundedAt");

-- CreateIndex
CREATE INDEX "Photo_orderId_idx" ON "Photo"("orderId");

-- CreateIndex
CREATE INDEX "Expense_branchId_spentAt_idx" ON "Expense"("branchId", "spentAt");

-- CreateIndex
CREATE INDEX "ExpenseEvent_expenseId_at_idx" ON "ExpenseEvent"("expenseId", "at");

-- CreateIndex
CREATE INDEX "Order_branchId_receivedAt_idx" ON "Order"("branchId", "receivedAt");

-- CreateIndex
CREATE INDEX "Payment_paidAt_idx" ON "Payment"("paidAt");

-- AddForeignKey
ALTER TABLE "ServicePrice" ADD CONSTRAINT "ServicePrice_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseEvent" ADD CONSTRAINT "ExpenseEvent_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseEvent" ADD CONSTRAINT "ExpenseEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseEvent" ADD CONSTRAINT "ExpenseEvent_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Isi awal untuk data yang sudah ada.
-- Harga yang berlaku sekarang menjadi titik awal riwayat harga.
INSERT INTO "ServicePrice" ("id", "serviceId", "sinceRev", "name", "nameEn", "unit", "priceRegular", "hoursRegular", "priceExpress", "hoursExpress", "active", "createdAt")
SELECT gen_random_uuid(), "id", 0, "name", "nameEn", "unit", "priceRegular", "hoursRegular", "priceExpress", "hoursExpress", "active", "updatedAt" FROM "Service";
UPDATE "Customer" c SET "lastOrderAt" = o."last" FROM (SELECT "customerId", MAX("receivedAt") AS "last" FROM "Order" GROUP BY "customerId") o WHERE o."customerId" = c."id";
-- Sebelum ada mode offline, setiap kejadian dicatat server saat itu juga.
UPDATE "OrderEvent" SET "recordedAt" = "at";

-- Pengaman yang tidak bisa ditulis di schema.prisma.
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount" CHECK ("amount" > 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount" CHECK ("amount" > 0);
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_size" CHECK ("bytes" > 0 AND "width" > 0 AND "height" > 0);
