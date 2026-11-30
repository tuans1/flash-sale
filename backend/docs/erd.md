# ERD (Entity Relationship Design)

## 1. Overview

This document defines the logical database design for the Flash Sale E-commerce project.

Primary goals:

- Prevent overselling
- Support inventory reservation
- Handle concurrent purchase requests safely
- Support idempotent order creation
- Maintain historical purchase data

## Current Scope: Phase 3

`users`, `products`, `carts`, `cart_items`, `flash_sales`,
`flash_sale_inventories`, `orders`, `order_items`, and
`inventory_reservations` are represented in
[the Prisma schema](../prisma/schema.prisma). Purchase idempotency is implemented;
reservation lifecycle processing below remains a future design requirement.

### Schema Decisions

- All primary keys and foreign keys use PostgreSQL UUID. Primary keys default to
  `gen_random_uuid()` in PostgreSQL, so SQL inserts and Prisma inserts behave
  consistently. This requires PostgreSQL 13 or newer, where the function is built in.
- Prisma model/field names use PascalCase/camelCase; `@@map` and `@map` preserve
  the existing plural snake_case table and column names.
- Money uses `DECIMAL(12,2)`, as specified below. Do arithmetic with Prisma
  Decimal and expose prices as decimal strings, not JavaScript floating-point
  numbers. This is a single-currency catalog; currency conversion is out of scope.
- Product description is nullable. Product status uses a PostgreSQL
  `product_status` enum, not unrestricted VARCHAR, and defaults to INACTIVE.
- Timestamps use `TIMESTAMPTZ(3)` for UTC-aware instants. Both timestamps default
  to the database time on insert; Prisma maintains `updatedAt` on updates. Raw
  SQL updates must explicitly maintain `updated_at`.
- `carts.user_id` is unique: a User has zero or one Cart, and each Cart has
  exactly one User. No cart lifecycle/status or archived carts are introduced.
- `(cart_id, product_id)` is unique: the same Product appears only once per Cart.
- Deleting a User cascades to its Cart and CartItems; deleting a Cart cascades to
  its CartItems. Product deletion is restricted while CartItems reference it;
  use INACTIVE to stop listing a product without silently removing cart contents.
- The product-status index supports visibility filtering. The cart-item
  product-ID index supports product reference lookups and FK checks. No separate
  cart-ID index is needed: the compound unique index already has cart-ID as its
  leading column. Unique email and cart-user indexes are not duplicated.
- CartItem holds only the selected Product and quantity, not price snapshots,
  stock counters, totals, or reservations. Prices/availability are revalidated
  during purchase. A cart is not an inventory guarantee.
- Phase 2 stores campaign/order/reservation statuses as PostgreSQL enums and
  uses TIMESTAMPTZ(3) for all new timestamps. The migration adds campaign,
  inventory, order amount, item subtotal and reservation CHECK constraints.
- A reservation has a unique `order_id`; a composite FK
  `(order_id, user_id, flash_sale_id)` references the corresponding unique
  tuple on `orders`, preventing identity/campaign mismatches. Prisma requires
  a matching composite unique index on the reservation side for the 1:1 relation.
- User and campaign deletion is restricted while orders/reservations reference
  them. Products referenced by campaigns or order items are also protected.
  Deleting an order cascades its items/reservation; there is no order deletion
  API, and lifecycle operations must update stock rather than delete orders.
- Phase 3 adds nullable `orders.idempotency_key` (VARCHAR(128)), with a format
  CHECK and a unique `(user_id, idempotency_key)` index. PostgreSQL permits
  multiple NULL keys, preserving historical/unkeyed orders.

### Validation and Error-Handling Boundaries

Authentication and user endpoints exist; product and cart CRUD endpoints are
not required. Schema-level rules are verified against PostgreSQL by
`test/database.e2e-spec.ts`.

The schema enforces required fields, UUID types, maximum VARCHAR lengths,
DECIMAL precision, enum values, uniqueness, foreign keys, and deletion rules.
It does **not** enforce every domain rule:

- Input validation must enforce UUIDs, normalized valid emails, and password
  requirements where applicable. Seeded product names, prices, and cart item
  quantities must also satisfy the schema and domain rules. Normalizing email means
  trimming and lowercasing before every identity lookup/write; the plain unique
  index is case-sensitive and does not perform normalization.
- Password hashing and excluding `passwordHash` from API responses are
  application responsibilities.
- Prisma 7 schema syntax cannot express CHECK constraints, so migrations add
  them by hand: `users_email_normalized_check`,
  `products_name_not_blank_check`, `products_price_non_negative_check`, and
  `cart_items_quantity_positive_check`, plus Phase 2 campaign, inventory,
  order-item and reservation constraints. PostgreSQL integration tests verify
  them. Prisma Migrate ignores CHECK constraints when diffing, so later
  generated migrations keep them. Never use `db push`, because it would skip
  them.
- If cart mutations are introduced later, validate product eligibility and use
  atomic writes/transactions for quantity changes and concurrent cart creation.
  CartItem changes do not automatically update the parent Cart's `updated_at`;
  update it explicitly in the same transaction.
- Map expected Prisma conflicts in feature services: P2002 to HTTP 409 for
  duplicate identity, P2003 to an appropriate reference/deletion conflict, and
  P2025 to HTTP 404 for a missing update/delete target. Propagate and log
  unexpected errors rather than hiding them.

### Migration Workflow

Prisma is pinned to 7.10.1. Copy `.env.example` to `.env` and set
`DATABASE_URL` (and `SHADOW_DATABASE_URL` if your database user cannot create
databases, or when using `prisma dev`).

| Command                                      | Purpose                                                          |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm db:generate`                           | Regenerate the client (also runs on `postinstall`)               |
| `pnpm db:migrate`                            | Development: create and apply a migration from schema changes    |
| `pnpm exec prisma migrate dev --create-only` | Create a migration to hand-edit (e.g. CHECKs) before applying it |
| `pnpm db:deploy`                             | CI/production: apply committed migrations only                   |

Without Docker or a local PostgreSQL, `pnpm exec prisma dev` starts a
throwaway local Prisma Postgres and prints its connection URLs.

Database integration tests (`pnpm test:e2e`) need a migrated database in
`DATABASE_URL`; they remove the rows they create.

For development/test scenarios, `pnpm db:seed` restores seeded rows and keeps
unrelated rows, `pnpm db:reset` deletes all rows, and `pnpm db:reseed` deletes
all rows before seeding. Use reset/reseed only on disposable databases; see
the [seed safety rules](../README.md#development-and-test-data). Campaign,
and inventory scenarios are now created when absent. Their settings/counters
are preserved by ordinary seeding; only reset/reseed starts fresh scenarios.
Orders and reservations are never seeded.

---

# 2. Entity Relationship Diagram

```text
User
 ├── Orders
 │     ├── OrderItems
 │     └── InventoryReservation
 │
 ├── InventoryReservations
 │
 └── Cart (Optional)
       └── CartItems

Product
 ├── FlashSales
 │     └── FlashSaleInventory
 │
 ├── OrderItems
 │
 └── CartItems (Optional)

FlashSale
 ├── FlashSaleInventory
 ├── InventoryReservations
 └── Orders

Order
 ├── InventoryReservation
 └── OrderItems
```

---

# 3. Tables

---

## users

### Purpose

Represents a buyer.

### Columns

| Column        | Type           | Constraints      |
| ------------- | -------------- | ---------------- |
| id            | UUID           | PK               |
| email         | VARCHAR(255)   | UNIQUE, NOT NULL |
| password_hash | VARCHAR(255)   | NOT NULL         |
| created_at    | TIMESTAMPTZ(3) | NOT NULL         |
| updated_at    | TIMESTAMPTZ(3) | NOT NULL         |

### Indexes

```sql
UNIQUE(email)
```

---

## products

### Purpose

Represents a product.

### Columns

| Column      | Type           | Constraints                |
| ----------- | -------------- | -------------------------- |
| id          | UUID           | PK                         |
| name        | VARCHAR(255)   | NOT NULL                   |
| description | TEXT           | NULL                       |
| price       | DECIMAL(12,2)  | NOT NULL                   |
| status      | product_status | NOT NULL, DEFAULT INACTIVE |
| created_at  | TIMESTAMPTZ(3) | NOT NULL                   |
| updated_at  | TIMESTAMPTZ(3) | NOT NULL                   |

### Status

```text
ACTIVE
INACTIVE
```

### Indexes

```sql
INDEX(status)
```

---

## flash_sales

### Purpose

Represents a flash sale campaign.

### Columns

| Column                | Type          | Constraints     |
| --------------------- | ------------- | --------------- |
| id                    | UUID          | PK              |
| product_id            | UUID          | FK products(id) |
| name                  | VARCHAR(255)  | NOT NULL        |
| sale_price            | DECIMAL(12,2) | NOT NULL        |
| start_at              | TIMESTAMPTZ(3)    | NOT NULL              |
| end_at                | TIMESTAMPTZ(3)    | NOT NULL              |
| max_quantity_per_user | INTEGER           | NOT NULL              |
| status                | flash_sale_status | NOT NULL, DEFAULT DRAFT |
| created_at            | TIMESTAMPTZ(3)    | NOT NULL              |
| updated_at            | TIMESTAMPTZ(3)    | NOT NULL              |

### Status

```text
DRAFT
SCHEDULED
ACTIVE
ENDED
CANCELLED
```

### Foreign Keys

```sql
product_id -> products.id
```

### Indexes

```sql
INDEX(product_id)
INDEX(status)
INDEX(start_at)
INDEX(end_at)
```

---

## flash_sale_inventories

### Purpose

Dedicated inventory pool for each flash sale.

### Columns

| Column             | Type      | Constraints |
| ------------------ | --------- | ----------- |
| id                 | UUID      | PK          |
| flash_sale_id      | UUID      | FK, UNIQUE  |
| total_quantity     | INTEGER   | NOT NULL    |
| available_quantity | INTEGER   | NOT NULL    |
| reserved_quantity  | INTEGER   | NOT NULL    |
| sold_quantity      | INTEGER   | NOT NULL    |
| updated_at         | TIMESTAMP | NOT NULL    |

### Foreign Keys

```sql
flash_sale_id -> flash_sales.id
```

### Unique Constraints

```sql
UNIQUE(flash_sale_id)
```

### Invariant

```text
total_quantity =
available_quantity +
reserved_quantity +
sold_quantity
```

### Indexes

```sql
INDEX(flash_sale_id)
```

---

## inventory_reservations

### Purpose

Tracks temporarily reserved inventory.

### Columns

| Column        | Type        | Constraints |
| ------------- | ----------- | ----------- |
| id            | UUID        | PK          |
| order_id      | UUID        | FK, UNIQUE  |
| flash_sale_id | UUID        | FK          |
| user_id       | UUID        | FK          |
| quantity      | INTEGER     | NOT NULL    |
| status        | reservation_status | NOT NULL, DEFAULT ACTIVE |
| expires_at    | TIMESTAMPTZ(3) | NOT NULL    |
| created_at    | TIMESTAMPTZ(3) | NOT NULL    |
| updated_at    | TIMESTAMPTZ(3) | NOT NULL    |

### Status

```text
ACTIVE
CONFIRMED
RELEASED
EXPIRED
```

### Foreign Keys

```sql
flash_sale_id -> flash_sales.id
user_id -> users.id
(order_id, user_id, flash_sale_id) -> orders.(id, user_id, flash_sale_id)
```

### Indexes

```sql
INDEX(flash_sale_id)
INDEX(user_id)
INDEX(status)
INDEX(expires_at)
INDEX(flash_sale_id, status)
```

### Processing Query

```sql
WHERE status = 'ACTIVE'
AND expires_at <= NOW()
```

---

## orders

### Purpose

Represents a purchase attempt.

### Columns

| Column          | Type          | Constraints |
| --------------- | ------------- | ----------- |
| id              | UUID          | PK          |
| user_id         | UUID          | FK          |
| flash_sale_id   | UUID          | FK          |
| idempotency_key | VARCHAR(128)  | NULL; optional purchase key |
| total_amount    | DECIMAL(12,2) | NOT NULL    |
| status          | order_status   | NOT NULL, DEFAULT PENDING |
| created_at      | TIMESTAMPTZ(3) | NOT NULL    |
| updated_at      | TIMESTAMPTZ(3) | NOT NULL    |

### Status

```text
PENDING
CONFIRMED
CANCELLED
EXPIRED
```

### Foreign Keys

```sql
user_id -> users.id
flash_sale_id -> flash_sales.id
```

### Unique Constraints

```sql
UNIQUE(id, user_id, flash_sale_id)
UNIQUE(user_id, idempotency_key)
```

### Indexes

```sql
INDEX(user_id)
INDEX(flash_sale_id)
INDEX(status)
INDEX(created_at)
INDEX(user_id, status)
```

### Notes

Phase 3 enforces key uniqueness per user across purchase campaigns. Non-null
keys must contain 1–128 ASCII letters, digits, dots, underscores, colons or
hyphens. A same-key retry must match the original campaign and quantity.
Unkeyed requests remain independent purchases; failed transactions do not
persist a key. See the [API contract](../README.md#phase-3---concurrency-and-idempotency).

---

## order_items

### Purpose

Stores purchased product information using snapshots.

### Columns

| Column                | Type          | Constraints |
| --------------------- | ------------- | ----------- |
| id                    | UUID          | PK          |
| order_id              | UUID          | FK          |
| product_id            | UUID          | FK          |
| product_name_snapshot | VARCHAR(255)  | NOT NULL    |
| unit_price_snapshot   | DECIMAL(12,2) | NOT NULL    |
| quantity              | INTEGER       | NOT NULL    |
| subtotal              | DECIMAL(12,2) | NOT NULL    |

### Foreign Keys

```sql
order_id -> orders.id
product_id -> products.id
```

### Indexes

```sql
INDEX(order_id)
INDEX(product_id)
```

---

## carts

### Purpose

User shopping cart.

### Columns

| Column     | Type           | Constraints |
| ---------- | -------------- | ----------- |
| id         | UUID           | PK          |
| user_id    | UUID           | FK, UNIQUE  |
| created_at | TIMESTAMPTZ(3) | NOT NULL    |
| updated_at | TIMESTAMPTZ(3) | NOT NULL    |

### Foreign Keys

```sql
user_id -> users.id
```

### Unique Constraints

```sql
UNIQUE(user_id)
```

---

## cart_items

### Purpose

Items stored inside a cart.

### Columns

| Column     | Type           | Constraints |
| ---------- | -------------- | ----------- |
| id         | UUID           | PK          |
| cart_id    | UUID           | FK          |
| product_id | UUID           | FK          |
| quantity   | INTEGER        | NOT NULL    |
| created_at | TIMESTAMPTZ(3) | NOT NULL    |
| updated_at | TIMESTAMPTZ(3) | NOT NULL    |

### Foreign Keys

```sql
cart_id -> carts.id
product_id -> products.id
```

### Unique Constraints

```sql
UNIQUE(cart_id, product_id)
```

### Indexes

```sql
INDEX(product_id)
```

---

# 4. Critical Constraints

## Inventory Consistency

```text
total_quantity
=
available_quantity
+
reserved_quantity
+
sold_quantity
```

Must always be true.

---

## Reservation Rules

```text
ACTIVE
  ├── CONFIRMED
  ├── RELEASED
  └── EXPIRED
```

Invalid transitions are forbidden.

---

## Order Rules

```text
PENDING
  ├── CONFIRMED
  ├── CANCELLED
  └── EXPIRED
```

Invalid transitions are forbidden.

---

## Idempotency

A purchase retry with the same:

```text
user_id
+
idempotency_key
```

must never create a second order.

---

# 5. Implementation Scope

Implemented through Phase 2:

- users
- products
- carts
- cart_items
- flash_sales
- flash_sale_inventories
- inventory_reservations
- orders
- order_items

The Phase 2 purchase endpoint creates pending orders and active reservations.
Reservation confirmation, cancellation, release and expiry transitions remain
future lifecycle work.

---

# 6. Concurrency Hotspots

The following tables will receive the highest write contention:

## flash_sale_inventories

Frequent updates:

```text
available_quantity
reserved_quantity
sold_quantity
```

This table requires atomic inventory updates.

---

## inventory_reservations

Frequent operations:

```text
create
confirm
release
expire
```

Must support retry-safe processing.

---

## orders

Frequent operations:

```text
create
confirm
cancel
expire
```

Must enforce idempotency.

---

# 7. Initial Purchase Flow

```text
User
  ↓
FlashSale Validation
  ↓
Atomic Inventory Reservation
  ↓
Create InventoryReservation
  ↓
Create Order (PENDING)
  ↓
Confirm
    OR
Expire
  ↓
Update Inventory
```

This flow is the core learning objective of the project and should be implemented before introducing Redis optimizations, queues, or distributed processing.
