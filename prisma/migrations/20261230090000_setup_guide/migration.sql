-- Panduan "Siapkan toko" untuk Owner: harga yang sudah dipastikan, dan petunjuk letak Pengaturan yang cukup dilihat sekali.
-- Toko yang harganya pernah disimpan Owner langsung dianggap sudah dicek.
ALTER TABLE "Shop" ADD COLUMN "pricesCheckedAt" TIMESTAMPTZ(3);
ALTER TABLE "Account" ADD COLUMN "guideSeenAt" TIMESTAMPTZ(3);
UPDATE "Shop" SET "pricesCheckedAt" = (SELECT max("at") FROM "AuditLog" WHERE "action" IN ('service.created', 'service.updated'));
