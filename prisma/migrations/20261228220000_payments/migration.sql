-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('SPEI', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD');

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'MXN',
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "paid_on" DATE NOT NULL,
    "months" INTEGER NOT NULL,
    "period_start" TIMESTAMPTZ NOT NULL,
    "period_end" TIMESTAMPTZ NOT NULL,
    "previous_paid_until" TIMESTAMPTZ,
    "was_exempt" BOOLEAN NOT NULL DEFAULT false,
    "voided_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_business_id_created_at_idx" ON "payments"("business_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_spei_reference_active_key" ON "payments"("reference") WHERE (method = 'SPEI'::"PaymentMethod" AND voided_at IS NULL);

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

