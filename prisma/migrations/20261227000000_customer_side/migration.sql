-- Milestone 3. Hanya menambah: tidak ada tabel, kolom, atau baris lama yang dihapus.
-- CreateEnum
CREATE TYPE "PromoKind" AS ENUM ('percent', 'amount');

-- CreateEnum
CREATE TYPE "WalletKind" AS ENUM ('topup', 'withdraw', 'pay', 'pay_back', 'points', 'redeem', 'package_bought', 'package_used', 'package_returned', 'package_closed');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('account', 'public', 'staff');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('new', 'accepted', 'done', 'rejected', 'cancelled');

-- CreateEnum
CREATE TYPE "TripKind" AS ENUM ('pickup', 'delivery');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('asked', 'planned', 'on_way', 'done', 'failed', 'cancelled');

-- AlterEnum
ALTER TYPE "EventKind" ADD VALUE 'track_link';

-- AlterEnum
ALTER TYPE "PayMethod" ADD VALUE 'balance';

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "address" VARCHAR(200) NOT NULL DEFAULT '',
ADD COLUMN     "balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "phoneKey" VARCHAR(24) NOT NULL DEFAULT '',
ADD COLUMN     "pointHold" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "points" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "covered" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fee" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pointRate" INTEGER,
ADD COLUMN     "promoCode" VARCHAR(24),
ADD COLUMN     "promoId" UUID,
ADD COLUMN     "subtotal" INTEGER,
ADD COLUMN     "trackIssuedAt" TIMESTAMPTZ(3),
ADD COLUMN     "trackToken" VARCHAR(43);

-- AlterTable
ALTER TABLE "Shop" ADD COLUMN     "bookingOpen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bookingPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pointValue" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pointsEvery" INTEGER,
ADD COLUMN     "redeemMin" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tripFee" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Promo" (
    "id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "titleEn" VARCHAR(80) NOT NULL DEFAULT '',
    "kind" "PromoKind" NOT NULL,
    "value" INTEGER NOT NULL,
    "maxDiscount" INTEGER,
    "minSpend" INTEGER NOT NULL DEFAULT 0,
    "startsOn" CHAR(10) NOT NULL,
    "endsOn" CHAR(10),
    "quota" INTEGER,
    "perCustomer" INTEGER,
    "listed" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Promo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackagePlan" (
    "id" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "nameEn" VARCHAR(60) NOT NULL DEFAULT '',
    "qtyCenti" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "validDays" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PackagePlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerPackage" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "nameEn" VARCHAR(60) NOT NULL DEFAULT '',
    "qtyCenti" INTEGER NOT NULL,
    "leftCenti" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "boughtAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CustomerPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderCover" (
    "orderId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "qtyCenti" INTEGER NOT NULL,

    CONSTRAINT "OrderCover_pkey" PRIMARY KEY ("orderId","packageId")
);

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "kind" "WalletKind" NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "pointHold" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "qtyCenti" INTEGER NOT NULL DEFAULT 0,
    "cash" INTEGER NOT NULL DEFAULT 0,
    "method" "PayMethod",
    "packageId" UUID,
    "orderId" UUID,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "accountId" UUID NOT NULL,
    "madeById" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockDoubt" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessLink" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "phoneKey" VARCHAR(24) NOT NULL,
    "accountId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AccessLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "source" "BookingSource" NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'new',
    "customerId" UUID,
    "name" VARCHAR(60) NOT NULL,
    "phone" VARCHAR(24) NOT NULL,
    "phoneKey" VARCHAR(24) NOT NULL,
    "address" VARCHAR(200) NOT NULL DEFAULT '',
    "speed" "Speed" NOT NULL,
    "items" JSONB NOT NULL,
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "promoCode" VARCHAR(24),
    "pickup" BOOLEAN NOT NULL,
    "delivery" BOOLEAN NOT NULL,
    "day" CHAR(10),
    "slot" VARCHAR(5),
    "tripFee" INTEGER NOT NULL DEFAULT 0,
    "reason" VARCHAR(200) NOT NULL DEFAULT '',
    "orderId" UUID,
    "handledById" UUID,
    "handledAt" TIMESTAMPTZ(3),
    "trackIssuedAt" TIMESTAMPTZ(3),
    "trackChanged" BOOLEAN NOT NULL DEFAULT false,
    "trackToken" VARCHAR(43),
    "createdDigest" CHAR(64) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "rev" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trip" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "kind" "TripKind" NOT NULL,
    "status" "TripStatus" NOT NULL DEFAULT 'planned',
    "bookingId" UUID,
    "orderId" UUID,
    "customerId" UUID,
    "name" VARCHAR(60) NOT NULL,
    "phone" VARCHAR(24) NOT NULL,
    "address" VARCHAR(200) NOT NULL,
    "day" CHAR(10),
    "slot" VARCHAR(5),
    "fee" INTEGER NOT NULL DEFAULT 0,
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "courierId" UUID,
    "statusAt" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "rev" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TripEvent" (
    "id" UUID NOT NULL,
    "tripId" UUID NOT NULL,
    "status" "TripStatus" NOT NULL,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "accountId" UUID NOT NULL,
    "madeById" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockDoubt" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TripEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Promo_code_key" ON "Promo"("code");

-- CreateIndex
CREATE INDEX "CustomerPackage_customerId_idx" ON "CustomerPackage"("customerId");

-- CreateIndex
CREATE INDEX "OrderCover_packageId_idx" ON "OrderCover"("packageId");

-- CreateIndex
CREATE INDEX "WalletEntry_customerId_at_idx" ON "WalletEntry"("customerId", "at");

-- CreateIndex
CREATE INDEX "WalletEntry_orderId_idx" ON "WalletEntry"("orderId");

-- CreateIndex
CREATE INDEX "WalletEntry_at_idx" ON "WalletEntry"("at");

-- CreateIndex
CREATE UNIQUE INDEX "AccessLink_tokenHash_key" ON "AccessLink"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessLink_customerId_idx" ON "AccessLink"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_orderId_key" ON "Booking"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_trackToken_key" ON "Booking"("trackToken");

-- CreateIndex
CREATE INDEX "Booking_branchId_rev_idx" ON "Booking"("branchId", "rev");

-- CreateIndex
CREATE INDEX "Booking_branchId_status_idx" ON "Booking"("branchId", "status");

-- CreateIndex
CREATE INDEX "Booking_customerId_idx" ON "Booking"("customerId");

-- CreateIndex
CREATE INDEX "Booking_phoneKey_idx" ON "Booking"("phoneKey");

-- CreateIndex
CREATE INDEX "Trip_branchId_rev_idx" ON "Trip"("branchId", "rev");

-- CreateIndex
CREATE INDEX "Trip_branchId_status_idx" ON "Trip"("branchId", "status");

-- CreateIndex
CREATE INDEX "Trip_bookingId_idx" ON "Trip"("bookingId");

-- CreateIndex
CREATE INDEX "Trip_orderId_idx" ON "Trip"("orderId");

-- CreateIndex
CREATE INDEX "TripEvent_tripId_at_idx" ON "TripEvent"("tripId", "at");

-- CreateIndex
CREATE INDEX "Customer_phoneKey_idx" ON "Customer"("phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "Order_trackToken_key" ON "Order"("trackToken");

-- CreateIndex
CREATE INDEX "Order_promoId_idx" ON "Order"("promoId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_promoId_fkey" FOREIGN KEY ("promoId") REFERENCES "Promo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackagePlan" ADD CONSTRAINT "PackagePlan_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPackage" ADD CONSTRAINT "CustomerPackage_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPackage" ADD CONSTRAINT "CustomerPackage_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PackagePlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPackage" ADD CONSTRAINT "CustomerPackage_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderCover" ADD CONSTRAINT "OrderCover_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderCover" ADD CONSTRAINT "OrderCover_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "CustomerPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "CustomerPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripEvent" ADD CONSTRAINT "TripEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripEvent" ADD CONSTRAINT "TripEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripEvent" ADD CONSTRAINT "TripEvent_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Isi awal untuk data yang sudah ada.
-- Pesanan lama tidak punya potongan maupun ongkos, jadi totalnya sama dengan jumlah barisnya.
UPDATE "Order" SET "subtotal" = "total";
ALTER TABLE "Order" ALTER COLUMN "subtotal" SET NOT NULL;
-- Link lacak untuk pesanan lama: 122 bit acak dari gen_random_uuid.
UPDATE "Order" SET "trackIssuedAt" = now(), "trackToken" = replace(gen_random_uuid()::text, '-', '');
-- Sama persis dengan phoneKey di shared/phone.ts.
UPDATE "Customer" c SET "phoneKey" = CASE WHEN n.mobile ~ '^8[0-9]{8,11}$' THEN '62' || n.mobile ELSE n.digits END
FROM (
  SELECT id, digits, CASE WHEN phone LIKE '+%' AND digits NOT LIKE '62%' THEN '' ELSE regexp_replace(regexp_replace(digits, '^62', ''), '^0', '') END AS mobile
  FROM (SELECT id, btrim(phone) AS phone, regexp_replace(phone, '[^0-9]', '', 'g') AS digits FROM "Customer") d
) n
WHERE n.id = c.id;

-- Pengaman yang tidak bisa ditulis di schema.prisma.
-- Nilai enum yang baru ditambahkan belum boleh dipakai di transaksi yang sama, jadi dibandingkan sebagai teks.
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_wallet" CHECK ("balance" >= 0 AND "points" >= 0 AND "pointHold" >= 0 AND ("pointHold" = 0 OR "points" = 0));
ALTER TABLE "Order" ADD CONSTRAINT "Order_charge" CHECK ("subtotal" >= 0 AND "covered" >= 0 AND "discount" >= 0 AND "fee" >= 0 AND "total" = "subtotal" - "covered" - "discount" + "fee");
ALTER TABLE "Order" ADD CONSTRAINT "Order_promo" CHECK (("promoId" IS NULL) = ("promoCode" IS NULL) AND ("promoId" IS NOT NULL OR "discount" = 0));
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_method" CHECK ("method"::text <> 'balance');
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_rules" CHECK (("pointsEvery" IS NULL OR "pointsEvery" > 0) AND "pointValue" >= 0 AND "redeemMin" >= 0 AND "tripFee" >= 0);
ALTER TABLE "Promo" ADD CONSTRAINT "Promo_rules" CHECK ("value" > 0 AND ("kind" <> 'percent' OR "value" <= 100) AND ("maxDiscount" IS NULL OR "maxDiscount" > 0) AND "minSpend" >= 0 AND ("quota" IS NULL OR "quota" > 0) AND ("perCustomer" IS NULL OR "perCustomer" > 0) AND "code" = upper("code"));
ALTER TABLE "PackagePlan" ADD CONSTRAINT "PackagePlan_amounts" CHECK ("qtyCenti" > 0 AND "price" >= 0 AND ("validDays" IS NULL OR "validDays" > 0));
ALTER TABLE "CustomerPackage" ADD CONSTRAINT "CustomerPackage_left" CHECK ("qtyCenti" > 0 AND "price" >= 0 AND "leftCenti" BETWEEN 0 AND "qtyCenti");
ALTER TABLE "OrderCover" ADD CONSTRAINT "OrderCover_qty" CHECK ("qtyCenti" > 0);
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_cash" CHECK (("cash" = 0 OR "method" IS NOT NULL) AND ("method" IS NULL OR "method"::text <> 'balance'));
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_plan" CHECK ("tripFee" >= 0 AND ("day" IS NULL) = ("slot" IS NULL) AND ("orderId" IS NULL OR "status" = 'done'));
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_plan" CHECK ("fee" >= 0 AND ("day" IS NULL) = ("slot" IS NULL));
