-- AlterTable
ALTER TABLE "businesses" ADD COLUMN "whatsapp_phone_number_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "businesses_whatsapp_phone_number_id_key" ON "businesses"("whatsapp_phone_number_id");
