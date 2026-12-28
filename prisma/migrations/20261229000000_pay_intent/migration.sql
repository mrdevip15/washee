-- Cara bayar pesanan, terpisah dari pembayaran yang sudah dicatat.
ALTER TABLE "Order" ADD COLUMN "payMethod" "PayMethod";
ALTER TABLE "Order" ADD COLUMN "qrisWhen" VARCHAR(5);

ALTER TABLE "Order" ADD CONSTRAINT "Order_pay_plan_check" CHECK (
  ("payMethod" IS NULL AND "qrisWhen" IS NULL)
  OR ("payMethod" = 'cash' AND "qrisWhen" IS NULL)
  OR ("payMethod" = 'balance' AND "qrisWhen" IS NULL)
  OR ("payMethod" = 'qris' AND "qrisWhen" IN ('now', 'later'))
);
