# Domain Model

## 1. Overview

### Purpose

This project focuses on learning backend engineering concepts through a Flash Sale system.

Key learning areas:

- Order processing
- Inventory reservation
- High-concurrency purchase handling
- Data consistency
- Transaction management
- Idempotency
- Retry handling
- Redis-based optimization
- Queue-based processing
- Performance testing
- Observability

### Scope

The domain is intentionally simplified to focus on flash sale processing and concurrency.

The sections below describe the long-term domain. The current implementation
includes transactional purchases and order lifecycle processing through Phase 5.
See [the current schema](../prisma/schema.prisma) and section 13 for boundaries.

Out of scope for the initial version:

- Shipping & delivery
- Product variants
- Product reviews & ratings
- Coupons & promotions
- Multi-vendor marketplace
- Real payment gateway integration
- Complex authorization
- Multi-product flash sale campaigns
- Product creation, update, and deletion APIs
- Cart APIs and campaign/inventory administration APIs

For MVP, each Flash Sale campaign contains exactly one Product.

---

# 2. User

## Purpose

Represents a customer participating in Flash Sale campaigns.

## Fields

- id
- email
- passwordHash
- createdAt
- updatedAt

## Relationships

- User → Orders (1:N)
- User → InventoryReservations (1:N)
- User → Cart (1:1, Optional)

## Business Rules

- Email must be unique.
- Email should be normalized before storage.
- Password must be securely hashed.
- PasswordHash must never be exposed via API.
- Purchase limits must be enforced per user and per Flash Sale.
- Duplicate retries must not create duplicate purchases.

## Notes

Authentication is required in Phase 1. User stores identity and password hashes;
authentication behavior does not require a separate database entity for the
planned JWT sign-in flow. Sessions and refresh-token persistence are not part of
this schema step.

For load testing, simulated users can be used. Simulated identity mechanisms must only be available in development and test environments.

---

# 3. Product

## Purpose

Represents a purchasable product.

## Fields

- id
- name
- description
- price
- status
- createdAt
- updatedAt

## Status

- ACTIVE
- INACTIVE

## Relationships

- Product → FlashSales (1:N)
- Product → OrderItems (1:N)
- Product → CartItems (1:N, Optional)

## Business Rules

- Product name is required.
- Price must be greater than or equal to zero.
- Price must use a decimal type, not floating-point arithmetic.
- New products default to INACTIVE and must be explicitly activated.
- Deleting a product referenced by a CartItem is forbidden; deactivate it instead.
- Inactive products cannot be purchased.
- Flash sale pricing is managed separately from product pricing.
- Updating a Product's price must not change existing order prices.

---

# 4. FlashSale

## Purpose

Represents a limited-time campaign for a specific product.

## Fields

- id
- productId
- name
- salePrice
- startAt
- endAt
- status
- maxQuantityPerUser
- createdAt
- updatedAt

## Status

- DRAFT
- SCHEDULED
- ACTIVE
- ENDED
- CANCELLED

## Relationships

- FlashSale → Product (N:1)
- FlashSale → FlashSaleInventory (1:1)
- FlashSale → Orders (1:N)
- FlashSale → InventoryReservations (1:N)

## Business Rules

- Product must exist.
- Product must be ACTIVE when purchases are allowed.
- Sale price must be greater than zero.
- Start time must be before end time.
- Purchases are allowed only during the campaign's valid period.
- Campaign inventory must be isolated from other campaigns.
- Backend must enforce purchase limits.
- A cancelled campaign must not accept new purchases.
- An ended campaign must not accept new purchases.
- Campaign status and time boundaries must both be validated when processing a purchase.
- Campaign inventory and sale price must not be changed arbitrarily after purchases or reservations have started.

## Notes

Campaign status may be maintained by background jobs, but purchase eligibility must also be validated using time boundaries.

For MVP, each Flash Sale campaign contains exactly one Product.

---

# 5. FlashSaleInventory

## Purpose

Dedicated inventory pool for a Flash Sale campaign.

This entity is the critical resource that must remain consistent under heavy concurrency.

## Fields

- id
- flashSaleId
- totalQuantity
- availableQuantity
- reservedQuantity
- soldQuantity
- updatedAt

## Relationships

- FlashSaleInventory → FlashSale (1:1)

## Invariant

    totalQuantity =
        availableQuantity +
        reservedQuantity +
        soldQuantity

## Inventory State Transitions

### Reserve

    availableQuantity -= quantity
    reservedQuantity += quantity

### Confirm

    reservedQuantity -= quantity
    soldQuantity += quantity

### Release

    reservedQuantity -= quantity
    availableQuantity += quantity

## Consistency Rules

- Quantities must never be negative.
- Inventory operations must be atomic.
- Overselling must never occur.
- Inventory updates must preserve the invariant.
- PostgreSQL is the source of truth.
- Redis must never be the final authority for inventory correctness.
- Every successful reservation must be accounted for.
- Reserved inventory must not be confirmed or released more than once.

---

# 6. InventoryReservation

## Purpose

Represents temporarily reserved inventory for an order.

Reservations prevent multiple customers from consuming the same inventory simultaneously while an order is awaiting confirmation.

## Fields

- id
- orderId
- flashSaleId
- userId
- quantity
- status
- expiresAt
- createdAt
- updatedAt

## Relationships

- InventoryReservation → Order (1:1)
- InventoryReservation → FlashSale (N:1)
- InventoryReservation → User (N:1)

The orderId must be unique to ensure that an Order can have at most one InventoryReservation.

## Status

- ACTIVE
- CONFIRMED
- RELEASED
- EXPIRED

## Business Rules

- Quantity must be greater than zero.
- Reservation must belong to an existing Order, FlashSale, and User.
- Reservation must reference the same User and FlashSale as its associated Order.
- A reservation can only be confirmed while valid.
- A reservation must not be confirmed after expiration.
- A reservation can only be released while ACTIVE.
- Release must restore inventory exactly once.
- Confirmation must convert reserved inventory into sold inventory exactly once.
- Reservation state transitions must be validated.
- Reservation processing must be idempotent.

## Lifecycle

    ACTIVE
      ├── CONFIRMED
      ├── RELEASED
      └── EXPIRED

## Notes

Reservation expiration can initially be handled through scheduled workers or cron jobs.

Queue-based processing can be introduced later.

Expiration and release processing must be safe to retry.

---

# 7. Order

## Purpose

Represents a purchase attempt and order lifecycle.

## Fields

- id
- userId
- flashSaleId
- status
- totalAmount
- idempotencyKey
- createdAt
- updatedAt

## Relationships

- Order → User (N:1)
- Order → FlashSale (N:1)
- Order → InventoryReservation (1:0..1)
- Order → OrderItems (1:N)

## Status

- PENDING
- CONFIRMED
- CANCELLED
- EXPIRED

## Business Rules

- Order must reference an existing User.
- Order must reference an existing FlashSale.
- Order must contain at least one OrderItem.
- Total amount must be calculated by the backend.
- Client-provided totals must never be trusted.
- Order status transitions must be validated.
- A pending order must have an active reservation.
- A confirmed order must have a confirmed reservation.
- A cancelled or expired order must not continue holding inventory.
- An order must not be confirmed more than once.
- A cancelled or expired order must not be confirmed.

## Idempotency

The following combination must be unique:

    (userId, idempotencyKey)

- Idempotency keys must be scoped to purchase operations.
- Repeated requests with the same key must return the same logical result.
- Retrying the same purchase must not create duplicate orders or reservations.
- Idempotency must be enforced by the backend and database.

Phase 3 accepts an optional `Idempotency-Key` header. With a key, retries return
the persisted order; changing the campaign or quantity returns 409. Keys have no
TTL, are case-sensitive and scoped per user across purchase campaigns. Without
a key, every request remains an independent purchase for backward compatibility.
Failed transactions do not retain the key. See the
[API contract](../README.md#phase-3---concurrency-and-idempotency).

## Status Transitions

    PENDING
      ├── CONFIRMED
      ├── CANCELLED
      └── EXPIRED

## Notes

For MVP, payment is simulated.

A successful purchase creates a pending order with an inventory reservation. The order can then be confirmed through a simulated confirmation flow.

---

# 8. OrderItem

## Purpose

Stores product information purchased within an order.

Snapshot fields preserve historical correctness.

## Fields

- id
- orderId
- productId
- productNameSnapshot
- unitPriceSnapshot
- quantity
- subtotal

## Relationships

- OrderItem → Order (N:1)
- OrderItem → Product (N:1)

## Business Rules

- Quantity must be greater than zero.
- Snapshot values must be captured during order creation.
- Snapshot values must not change after order creation.
- Historical orders must not depend on current Product data.
- Subtotal must be calculated by the backend.
- OrderItem product must match the Product associated with the Order's FlashSale.

## Calculation

    subtotal = unitPriceSnapshot * quantity

    order.totalAmount = SUM(orderItems.subtotal)

## Notes

For MVP, each FlashSale contains exactly one Product, so each Order is expected to contain one OrderItem.

The OrderItem structure can still be retained to support future extensions.

---

# 9. Cart

## Purpose

Temporary shopping basket.

Cart does not reserve inventory.

## Fields

- id
- userId
- createdAt
- updatedAt

## Relationships

- Cart → User (1:1)
- Cart → CartItems (1:N)

## Business Rules

- One active cart per user.
- The schema stores at most one cart per user. Seed data can provide a populated,
  empty, or absent cart; there is no cart status or archived-cart history.
- Deleting a User deletes its Cart and CartItems. Deleting a Cart deletes its
  CartItems.
- Cart contents do not guarantee inventory.
- Availability must be revalidated during purchase.
- Seeded cart items do not reserve Flash Sale inventory.

---

# 10. CartItem

## Purpose

Represents a product inside a cart.

## Fields

- id
- cartId
- productId
- quantity
- createdAt
- updatedAt

## Relationships

- CartItem → Cart (N:1)
- CartItem → Product (N:1)

## Business Rules

- Quantity must be greater than zero.
- A product can appear only once in a cart.
- Cart items do not reserve inventory.
- Product availability and pricing must be revalidated during purchase.

---

# 11. Domain Relationships

    User
    ├── Orders
    │   ├── OrderItems
    │   └── InventoryReservation (0..1)
    │
    ├── InventoryReservations
    │
    └── Cart (Optional)
        └── CartItems
            └── Product

    Product
    ├── FlashSales
    │   └── FlashSaleInventory
    │
    ├── OrderItems
    │
    └── CartItems (Optional)

    FlashSale
    ├── FlashSaleInventory (1:1)
    ├── Orders (1:N)
    └── InventoryReservations (1:N)

    Order
    ├── InventoryReservation (0..1)
    └── OrderItems (1:N)

---

# 12. Core Domain Invariants

## Inventory

- Inventory must never be negative.
- Overselling must never occur.
- Total inventory must always satisfy:

  totalQuantity =
  availableQuantity +
  reservedQuantity +
  soldQuantity

- Every reservation must be accounted for.
- Release and confirmation operations must be applied exactly once.
- Available inventory must never exceed total inventory.

## Orders

- Every Order must have a valid User and FlashSale.
- Every Order must have at least one OrderItem.
- Every Order must have exactly one reservation once the purchase flow successfully completes.
- Order total must equal the sum of its OrderItems.
- Invalid status transitions are forbidden.
- Confirmed Orders must reference confirmed reservations.
- Cancelled or expired Orders must not retain active reservations.

## Reservations

- Every reservation must reference a valid Order, User, and FlashSale.
- Reservation User and FlashSale must match the associated Order.
- Expired reservations cannot be confirmed.
- Released reservations cannot be released again.
- Reservation processing must be retry-safe.
- Concurrent processing must not corrupt inventory.

## Flash Sale

- Purchases are allowed only during the campaign period.
- Campaign inventory is isolated.
- Purchase limits must be enforced by the backend.
- Cancelled campaigns must not accept new reservations.
- Inactive products must not be purchased through Flash Sale campaigns.

## Purchase Limit

The purchase limit is enforced per User and per FlashSale.

The quantity counted toward the limit includes:

- Quantity from confirmed orders.
- Quantity from active inventory reservations.

Released and expired reservations do not count toward the purchase limit.

---

# 13. Implementation Phases

## Phase 1 - Foundation (Completed)

- Authentication
- User
- Product
- Cart
- CartItem
- PostgreSQL and Prisma

Only User, Product, Cart, and CartItem are persisted in this phase, with
ProductStatus as the only enum. Products and optional carts are supplied by
development/test seed data. Product reads may be added when needed, but product
and cart CRUD APIs are not required; purchasing does not depend on a cart.

## Phase 2 - Order Flow (Completed)

- FlashSale
- FlashSaleInventory
- InventoryReservation
- Order
- OrderItem

Campaign and inventory scenarios are seeded, without administration CRUD.
Purchasing creates a PENDING order, one item with immutable snapshots and an
ACTIVE reservation in a single transaction. Order reads are owner-scoped.
Campaign/product status, time boundaries, available stock and cumulative
per-user limits are enforced. Confirmation/cancellation transitions were deferred
to Phase 5.

## Phase 3 - Concurrency (Completed)

- Atomic conditional stock updates and cumulative per-user limits in one
  READ COMMITTED PostgreSQL transaction.
- Optional purchase idempotency with database uniqueness and transaction-scoped
  locks shared across application instances.
- Real database concurrency tests for same-key retries, conflicting payloads,
  overselling prevention, cumulative limits and rollback/retry.

## Phase 4 - Performance (Completed)

- No new entities or business rules. Redis stores only rate-limit counters and
  short-lived campaign read caches; stock, orders and reservations stay in
  PostgreSQL, and purchase decisions never read Redis.
- Displayed inventory counters may lag by up to the cache TTL (2 s).
- The cumulative per-user limit is serialized per user and campaign, and the
  inventory row is updated last; invariants and API outcomes are unchanged.
- Too many requests answer 429 before any business rule is evaluated.

## Phase 5 - Advanced Processing (Current)

- Owner-scoped, retry-safe confirmation and cancellation; confirmation cannot
  succeed after the reservation deadline.
- A scheduled worker expires elapsed ACTIVE reservations in PostgreSQL
  transactions, releases inventory and retries failures on subsequent scans.
- Elapsed reservations hold inventory and count toward limits until processed.
  A separate queue is deferred; see the [operational boundaries](../README.md#phase-5---order-lifecycle-and-expiration).

## Out of Scope

- Real Payment
- Shipping
- Coupons
- Product Variants
- Multi-product Campaigns

## Future Purchase-Flow Learning Goal

    Purchase Request
          ↓
    Validate Campaign & Purchase Limit
          ↓
    Reserve Inventory
          ↓
    Create Order
          ↓
    Order Confirmation / Expiration
          ↓
    Inventory Completion or Release

Phase 1 establishes identity and seeded catalog/cart data. Later purchase flow
implementation should optimize for correctness, consistency, and concurrency
handling before introducing Redis optimizations or distributed processing.
