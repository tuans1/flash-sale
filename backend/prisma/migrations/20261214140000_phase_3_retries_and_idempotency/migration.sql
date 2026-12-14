CREATE TYPE "EmailErrorCategory" AS ENUM ('TRANSIENT', 'PERMANENT');

ALTER TABLE "Email"
ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastErrorCategory" "EmailErrorCategory",
ADD COLUMN "lastErrorAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Email_idempotencyKey_key"
ON "Email"("idempotencyKey");
