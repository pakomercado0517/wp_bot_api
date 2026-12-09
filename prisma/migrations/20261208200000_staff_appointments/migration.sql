ALTER TYPE "FlowStep" ADD VALUE 'BOOK_STAFF';

CREATE TABLE "staff" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_business_id_idx" ON "staff"("business_id");

ALTER TABLE "staff" ADD CONSTRAINT "staff_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "staff" ("id", "business_id", "name", "is_active", "sort_order", "created_at", "updated_at")
SELECT
    'staff_' || "id",
    "id",
    'Principal',
    true,
    0,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "businesses";

ALTER TABLE "appointments" ADD COLUMN "staff_id" TEXT;

UPDATE "appointments" AS appointment
SET "staff_id" = staff."id"
FROM "staff" AS staff
WHERE staff."business_id" = appointment."business_id";

ALTER TABLE "appointments" ALTER COLUMN "staff_id" SET NOT NULL;

DROP INDEX "appointments_business_id_starts_at_key";

CREATE UNIQUE INDEX "appointments_staff_id_starts_at_key" ON "appointments"("staff_id", "starts_at");

CREATE INDEX "appointments_business_id_starts_at_idx" ON "appointments"("business_id", "starts_at");

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
