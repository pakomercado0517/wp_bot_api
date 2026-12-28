-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "billing_exempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "paid_until" TIMESTAMPTZ;

-- Los negocios que ya existen no se cobran; los nuevos nacen sin vigencia.
UPDATE "businesses" SET "billing_exempt" = true;
