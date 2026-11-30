-- CreateEnum
CREATE TYPE "flash_sale_status" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "reservation_status" AS ENUM ('ACTIVE', 'CONFIRMED', 'RELEASED', 'EXPIRED');

-- CreateTable
CREATE TABLE "flash_sales" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "sale_price" DECIMAL(12,2) NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "flash_sale_status" NOT NULL DEFAULT 'DRAFT',
    "max_quantity_per_user" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flash_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flash_sale_inventories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "flash_sale_id" UUID NOT NULL,
    "total_quantity" INTEGER NOT NULL,
    "available_quantity" INTEGER NOT NULL,
    "reserved_quantity" INTEGER NOT NULL DEFAULT 0,
    "sold_quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flash_sale_inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "flash_sale_id" UUID NOT NULL,
    "status" "order_status" NOT NULL DEFAULT 'PENDING',
    "total_amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name_snapshot" VARCHAR(255) NOT NULL,
    "unit_price_snapshot" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "flash_sale_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "reservation_status" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "flash_sales_product_id_idx" ON "flash_sales"("product_id");

-- CreateIndex
CREATE INDEX "flash_sales_status_start_at_end_at_idx" ON "flash_sales"("status", "start_at", "end_at");

-- CreateIndex
CREATE UNIQUE INDEX "flash_sale_inventories_flash_sale_id_key" ON "flash_sale_inventories"("flash_sale_id");

-- CreateIndex
CREATE INDEX "orders_user_id_created_at_id_idx" ON "orders"("user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "orders_flash_sale_id_idx" ON "orders"("flash_sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_id_user_id_flash_sale_id_key" ON "orders"("id", "user_id", "flash_sale_id");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_order_id_key" ON "inventory_reservations"("order_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_user_id_flash_sale_id_status_idx" ON "inventory_reservations"("user_id", "flash_sale_id", "status");

-- CreateIndex
CREATE INDEX "inventory_reservations_flash_sale_id_idx" ON "inventory_reservations"("flash_sale_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_status_expires_at_idx" ON "inventory_reservations"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_order_id_user_id_flash_sale_id_key" ON "inventory_reservations"("order_id", "user_id", "flash_sale_id");

-- AddForeignKey
ALTER TABLE "flash_sales" ADD CONSTRAINT "flash_sales_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flash_sale_inventories" ADD CONSTRAINT "flash_sale_inventories_flash_sale_id_fkey" FOREIGN KEY ("flash_sale_id") REFERENCES "flash_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_flash_sale_id_fkey" FOREIGN KEY ("flash_sale_id") REFERENCES "flash_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_order_id_user_id_flash_sale_id_fkey" FOREIGN KEY ("order_id", "user_id", "flash_sale_id") REFERENCES "orders"("id", "user_id", "flash_sale_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_flash_sale_id_fkey" FOREIGN KEY ("flash_sale_id") REFERENCES "flash_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma does not represent CHECK constraints in schema.prisma.
ALTER TABLE "flash_sales"
  ADD CONSTRAINT "flash_sales_name_not_blank_check" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "flash_sales_price_positive_check" CHECK ("sale_price" > 0),
  ADD CONSTRAINT "flash_sales_period_check" CHECK ("start_at" < "end_at"),
  ADD CONSTRAINT "flash_sales_purchase_limit_positive_check" CHECK ("max_quantity_per_user" > 0);

ALTER TABLE "flash_sale_inventories"
  ADD CONSTRAINT "flash_sale_inventories_non_negative_check" CHECK (
    "total_quantity" >= 0 AND "available_quantity" >= 0
    AND "reserved_quantity" >= 0 AND "sold_quantity" >= 0
  ),
  ADD CONSTRAINT "flash_sale_inventories_balance_check" CHECK (
    "total_quantity"::bigint =
      "available_quantity"::bigint + "reserved_quantity"::bigint + "sold_quantity"::bigint
  );

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_total_positive_check" CHECK ("total_amount" > 0);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_name_not_blank_check" CHECK (length(btrim("product_name_snapshot")) > 0),
  ADD CONSTRAINT "order_items_quantity_positive_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "order_items_price_positive_check" CHECK ("unit_price_snapshot" > 0),
  ADD CONSTRAINT "order_items_subtotal_check" CHECK ("subtotal" = "unit_price_snapshot" * "quantity");

ALTER TABLE "inventory_reservations"
  ADD CONSTRAINT "inventory_reservations_quantity_positive_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "inventory_reservations_expiration_check" CHECK ("expires_at" > "created_at");
