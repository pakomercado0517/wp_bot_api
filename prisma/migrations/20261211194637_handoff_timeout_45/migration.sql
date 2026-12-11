-- AlterTable
ALTER TABLE "businesses" ALTER COLUMN "handoff_timeout_minutes" SET DEFAULT 45;

-- Los negocios existentes están en 120. El plazo válido queda entre 30 y 60.
UPDATE "businesses"
SET "handoff_timeout_minutes" = 45
WHERE "handoff_timeout_minutes" < 30
   OR "handoff_timeout_minutes" > 60;
