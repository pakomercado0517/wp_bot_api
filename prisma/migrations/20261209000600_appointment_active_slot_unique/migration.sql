DROP INDEX "appointments_staff_id_starts_at_key";

CREATE UNIQUE INDEX "appointments_staff_id_starts_at_active_key" ON "appointments"("staff_id", "starts_at") WHERE ("status" IN ('PENDING', 'CONFIRMED'));
