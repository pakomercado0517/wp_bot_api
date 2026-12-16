-- AlterEnum
ALTER TYPE "FlowStep" ADD VALUE 'CATALOG_DETAIL';

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN "booking_confirmation_note" TEXT NOT NULL DEFAULT '';
