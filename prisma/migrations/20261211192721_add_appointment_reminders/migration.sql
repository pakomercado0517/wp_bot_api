-- AlterEnum
ALTER TYPE "FlowStep" ADD VALUE 'APPOINTMENT_REMINDER';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "reminder_24h_sent_at" TIMESTAMPTZ,
ADD COLUMN     "reminder_2h_sent_at" TIMESTAMPTZ;
