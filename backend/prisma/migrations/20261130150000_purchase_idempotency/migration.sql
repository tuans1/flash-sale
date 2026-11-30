ALTER TABLE "orders"
ADD COLUMN "idempotency_key" VARCHAR(128),
ADD CONSTRAINT "orders_idempotency_key_format_check"
CHECK ("idempotency_key" IS NULL OR "idempotency_key" ~ '^[A-Za-z0-9._:-]{1,128}$');

CREATE UNIQUE INDEX "orders_user_id_idempotency_key_key"
ON "orders"("user_id", "idempotency_key");
