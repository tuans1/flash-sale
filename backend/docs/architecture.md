# Architecture

## Overview

This project is a personal Flash Sale E-commerce system built primarily to learn:

- Backend Architecture
- PostgreSQL
- Prisma
- Inventory Reservation
- High-Concurrency Processing
- Redis
- Background Jobs
- Event-Driven Design

The system starts as a Modular Monolith and may evolve later.

Current priority:

1. Correctness
2. Consistency
3. Maintainability
4. Performance
5. Scalability

---

# Architectural Style

## Phase 1 - Foundation

Phase 1 includes Authentication and Users, with Product, Cart, and CartItem
persisted as seed data. Product reads may be added when needed, but product and
cart CRUD APIs are not required. The later module examples describe planned
responsibilities, not modules to generate now.

```text
prisma.config.ts            (Prisma CLI config: schema, migrations, DATABASE_URL)
prisma/
├── schema.prisma
└── migrations/             (committed SQL; source of truth for the database)

src/
├── auth/
│   ├── controllers/auth.controller.ts
│   ├── services/auth.service.ts, password.service.ts (bcrypt)
│   ├── providers/jwt-auth.provider.ts (loads the user per request)
│   ├── dto/                (register, login, auth response)
│   └── auth.module.ts
├── users/
│   ├── controllers/users.controller.ts
│   ├── services/users.service.ts
│   ├── dto/                (Zod schemas + inferred DTO types)
│   └── users.module.ts
├── products/               (optional reads when needed)
├── config/
│   └── env.validation.ts   (fail-fast environment validation)
├── database/
│   ├── generated/prisma/   (generated client, not committed)
│   ├── prisma.service.ts
│   └── database.module.ts
├── app.module.ts
└── main.ts
```

Prisma uses an ESM client with `.js` relative imports for the existing NodeNext
TypeScript configuration, and the `@prisma/adapter-pg` driver adapter that
Prisma 7 requires.

### Database Integration

- `PrismaService` extends the generated `PrismaClient`. It is a regular Nest
  provider, so Nest creates exactly one instance and therefore one `pg`
  connection pool. Never call `new PrismaClient()` elsewhere.
- `DatabaseModule` provides and exports `PrismaService`. It is intentionally not
  `@Global()`: each feature module imports it, which keeps dependencies explicit.
- Startup fails fast: `ConfigModule` validates `DATABASE_URL`, and
  `onModuleInit` runs `SELECT 1` because the pg adapter connects lazily.
- Shutdown is graceful: `main.ts` calls `enableShutdownHooks()`, and the client
  disconnects in `onApplicationShutdown`, which Nest runs after the HTTP server
  has closed, so in-flight requests can still finish their queries.

### Request Validation and DTOs

- DTOs are Zod schemas with inferred types (`registerSchema` →
  `RegisterDto`), validated by Nest's built-in `StandardSchemaValidationPipe`,
  registered once as an `APP_PIPE` provider so tests that boot `AppModule` get
  it too. Invalid input answers 400 with one message per field.
- Request schemas use `z.strictObject()`: unknown fields (e.g. `role`) are a
  400, not silently dropped.
- Response DTOs are a Prisma `select` plus its payload type, so secret columns
  such as `passwordHash` are never loaded, let alone returned.
- Services throw Nest HTTP exceptions; expected Prisma errors are mapped there
  (P2002 → 409). Unexpected errors propagate as 500.

### Users (Step 3)

- `GET /users/:id`, `GET /users?email=`, both requiring a bearer token. Email
  is normalized (trim + lowercase) by the shared `emailSchema` before any write
  or lookup. There is no `POST /users`: sign-up is `POST /auth/register` only.
- `UsersService` is exported for `AuthModule`. Only `findCredentials()` ever
  reads `passwordHash`; every other query uses the public `select`.

### Authentication (Step 4)

- `POST /auth/register` (201) and `POST /auth/login` (200) return
  `{ accessToken, tokenType: 'Bearer', expiresIn, user }`.
- Passwords are hashed with bcrypt at cost 12. bcrypt silently truncates input
  after 72 bytes and stops at a NUL byte, so register rejects such passwords and
  login treats them as wrong.
- Login always runs one bcrypt compare (against a dummy hash when the email is
  unknown) and returns the same 401 body for unknown email and wrong password.
- JWTs are HS256, issued and verified by `@nestjs/authentication`
  (`TokenService`, `JwtBearerProvider`) with a 15-minute TTL. Refresh tokens are
  off. `JWT_SECRET` must be at least 32 bytes, or the app refuses to start.
- The global guard protects every route; public routes opt out with
  `@Public()`. The JWT provider reloads the user on every request, so a deleted
  user's token stops working at once.
- Known limitations, accepted for Phase 1:
  - register answers 409 for an existing email, which reveals that it exists
  - there is no rate limiting on login yet (added in Phase 4)
  - an access token can't be revoked before it expires
  - there is no RBAC: any signed-in user can look up any user

### Development and Test Data

Seeded products, users, carts, and cart items come from `prisma/seed/data.ts`.
`pnpm db:seed` restores the seeded dataset while retaining unrelated rows;
`pnpm db:reseed` deletes all rows and seeds again, and `pnpm db:reset` only
deletes rows. Use reset/reseed only on disposable development/test databases;
see the [seed safety rules](../README.md#development-and-test-data).
Phase 2 adds ten campaign/inventory scenarios. Unlike catalog/cart data,
campaigns and inventory are create-only: ordinary seeding never replenishes
stock or changes an existing campaign. Orders and reservations are not seeded.
No administrative CRUD APIs are needed to prepare or reset test scenarios.

## Phase 2 - Order Flow

- `FlashSalesModule` owns campaign reads and purchase eligibility: campaign and
  product must be ACTIVE, and the current instant must be in `[startAt, endAt)`.
- `OrdersModule` exposes `POST /flash-sales/:id/purchase`, `GET /orders`, and
  `GET /orders/:id`. Identity comes from `@CurrentUser('id')`, never the body.
  Order reads always filter by that user; another user's order answers 404.
- `InventoryModule` performs a conditional decrement of available stock and
  increment of reserved stock. `ReservationsModule` checks the cumulative
  ACTIVE/CONFIRMED reservation quantity and creates the ACTIVE reservation.
- `OrdersService` coordinates all writes in one Prisma transaction: load and
  validate campaign, reserve inventory, recheck campaign time after any lock
  wait, create the order/item snapshots, and create its reservation. Any error
  rolls back every write. The inventory update holds the campaign inventory row
  lock until commit, also serializing the cumulative per-user limit check.
- Prices and totals use Prisma Decimal; response mappers expose two-decimal
  strings. Snapshots retain the original product name and campaign sale price.
- Database CHECKs enforce valid campaign periods, positive prices/quantities,
  non-negative balanced inventory and correct item subtotals. A composite
  reservation-to-order FK enforces matching user/campaign identity. The
  composite unique indexes on both sides are required by Prisma for that 1:1
  relation; `order_id` is also unique independently.
- At the end of Phase 2, reservations recorded a 15-minute `expiresAt` but
  lifecycle processing was deferred to Phase 5.

## Phase 3 - Concurrency

- Purchase accepts an optional validated `Idempotency-Key` header. Omission
  preserves unkeyed purchase behavior. Non-null keys are unique per user across
  campaigns, enforced by the database; existing orders retain NULL keys.
- Before campaign validation or stock allocation, a keyed purchase takes a
  PostgreSQL transaction-scoped advisory lock on a hash of the purchase
  namespace, user ID and key. It then reads the matching order: same campaign
  and quantity replay that order; a different payload answers 409.
- Locks live in PostgreSQL, not application memory. A concurrent retry on a
  second instance waits until commit/rollback. Hash collisions only serialize
  unrelated requests: lookup and uniqueness still use the full user/key pair.
  All purchase paths take the key lock before the inventory row lock.
- Transactions explicitly use READ COMMITTED so reads after a lock wait see
  the preceding committed order/reservations. A failure rolls back every write,
  releases locks and leaves the key reusable. No response cache or key TTL is
  introduced; replays map the current persisted order.
- `@nestjs/idempotency` was considered, but its interceptor/store lifecycle is
  separate from this Prisma purchase transaction. Keeping deduplication with
  the order avoids a commit/cache gap and extra persistence/dependencies.
- Real PostgreSQL e2e tests exercise 20 same-key retries across two application
  instances, payload conflicts, user scoping, 24 buyers for 10 units,
  cumulative-limit races, rollback/retry, and database uniqueness/format checks.
  Phase 4 still owns k6/1,000-request performance testing. Default Prisma
  transaction timeouts remain unchanged (superseded in Phase 4).

## Phase 4 - Performance

- `RedisModule` creates one shared `@redis/client` connection (`REDIS_CLIENT`)
  and pings it during bootstrap: `REDIS_URL` is required and the app fails fast
  when Redis is unreachable. Commands fail immediately while disconnected
  (offline queue disabled), so Redis outages after startup fail open.
- `RateLimitModule` registers `@nestjs/throttler` as a global guard after the
  authentication guard. Three named limits share one Redis storage: `default`
  (every route, per user or per IP when anonymous), `auth` (login/register per
  IP, opt-in with `@RateLimit('auth')`) and `purchase` (per user, opt-in with
  `@RateLimit('purchase')`). Keys are `{limit}:{tracker}`, not per route, so a
  limit covers all its routes and campaigns. The storage is an atomic Lua
  fixed window in Redis, shared by every instance; Redis errors skip limiting.
- `FlashSalesModule` caches the two public reads with `@nestjs/cache-manager`
  and `@keyv/redis` on a separate connection (cache-manager disconnects its
  store on shutdown), for `FLASH_SALE_CACHE_TTL_MS`. Cache errors fall back to
  PostgreSQL. `findForPurchase` never uses the cache: Redis is not involved in
  any purchase decision.
- The purchase transaction keeps Phase 3 guarantees but defers the hot-row
  lock: key lock and replay, eligibility, a lock-free sold-out pre-check,
  order/item insert, reservation insert, then the conditional inventory update.
  The cumulative limit is serialized by its own advisory lock on user and
  campaign instead of the inventory row. Lock order is key → user/campaign →
  inventory row. Transactions use a 10 s pool wait and 10 s timeout; Prisma
  P2028 maps to 503.
- `DATABASE_POOL_SIZE` sets the `PrismaPg` pool. k6 (`tools/k6/purchase.js`)
  validates 1,000 buyers against 100 units, including idempotent retries; the
  measured bottleneck is CPU in the single Node.js process (README).

## Phase 5 - Order Lifecycle

- Owner-scoped confirmation and cancellation, and scheduled expiration, lock
  the order row first. Reservation status, inventory counters and order status
  change in one PostgreSQL transaction. Repeating the same terminal action is
  safe; incompatible transitions return 409.
- Confirmation checks the database clock after acquiring the inventory row
  lock. Expiration uses the database clock and rechecks after locking the order.
  Cancellation may win after the deadline if expiry has not processed it yet.
- Every enabled instance scans bounded batches of expired reservations. Failed
  items are logged and retried after a scan wraps; scans retry after failure.
  Order row locks make simultaneous workers safe. The scheduled scan does not
  introduce a separate queue; it can lag during a backlog or outage.

## Current

Feature-Based Modular Monolith

```text
Controller
    ↓
Service
    ↓
Repository (only when necessary)
    ↓
Prisma
    ↓
PostgreSQL
```

Each domain owns its own:

- Controllers
- Services
- Repositories (when necessary)
- DTOs

Business logic belongs in Services.

Simple database access can use the shared PrismaService from the owning feature
service. Introduce a feature-specific repository only for substantial queries or
persistence logic that needs to be separated; do not add pass-through wrappers.

Controllers should remain thin.

---

# Architecture Principles

## 1. Modular Design

Every business domain has its own module.

Examples:

- Users
- Products
- FlashSales
- Inventory
- Reservations
- Orders

Modules communicate through services.

Avoid direct module-to-module database access.

---

## 2. Thin Controllers

Controllers should:

- Validate request input
- Call Service methods
- Return responses

Controllers should NOT:

- Perform business logic
- Execute Prisma queries
- Implement transactions

Bad:

```ts
@Post()
async create() {
  return this.prisma.order.create(...)
}
```

Good:

```ts
@Post()
async create(dto: CreateOrderDto) {
  return this.ordersService.create(dto);
}
```

---

## 3. Business Logic in Services

Services contain:

- Validation
- Business Rules
- Transaction Coordination
- Inventory Rules
- Reservation Rules

Examples:

```text
Create Order

Reserve Inventory

Confirm Reservation

Expire Reservation

Cancel Order
```

---

## 4. Repositories Only When Necessary

When introduced, feature-specific repositories are responsible for:

- Prisma queries
- Data persistence
- Query optimization

Services may contain simple Prisma queries, but should not contain large
persistence-specific query implementations.

Acceptable for a simple operation:

```ts
OrdersService
    -> prisma.order.create()
```

Use a repository when persistence logic warrants separation:

```ts
OrdersService
    -> OrderRepository.create()
```

---

## 5. PostgreSQL Is The Source Of Truth

Database consistency must rely on PostgreSQL.

Redis is an optimization layer only.

Never rely on Redis as the only source of inventory correctness.

---

## 6. Incremental Complexity

Start simple.

Do NOT introduce:

- CQRS
- Event Sourcing
- Microservices
- Distributed Transactions

until there is a real need.

Prefer solving problems with:

- Transactions
- Constraints
- Indexes
- Clean Service Design

before introducing additional patterns.

---

# Source Structure

## Root Structure

```text
src/
├── users/
├── products/
├── flash-sales/
├── inventory/
├── reservations/
├── orders/
│
├── database/
├── common/
├── config/
│
├── app.module.ts
└── main.ts
```

---

# Module Structure

Each module follows the same convention.

Example:

```text
orders/

├── controllers/
│   └── orders.controller.ts
│
├── services/
│   └── orders.service.ts
│
├── repositories/
│   └── orders.repository.ts
│
├── dto/
│   ├── create-order.dto.ts
│   └── confirm-order.dto.ts
│
├── entities/
│   └── order.entity.ts
│
└── orders.module.ts
```

---

# Users Module

```text
users/

├── controllers/
├── services/
├── repositories/
├── dto/
└── users.module.ts
```

Responsibilities:

- User Management
- Authentication Support

---

# Products Module

```text
products/

├── controllers/
├── services/
├── repositories/
├── dto/
└── products.module.ts
```

Responsibilities:

- Product reads and visibility when needed by the purchase experience
- Seeded product data; no product administration CRUD

---

# Flash Sales Module

```text
flash-sales/

├── controllers/
├── services/
├── repositories/
├── dto/
└── flash-sales.module.ts
```

Responsibilities:

- Seeded campaign configuration; no campaign administration CRUD
- Campaign Validation
- Campaign Rules

---

# Inventory Module

```text
inventory/

├── services/
├── repositories/
└── inventory.module.ts
```

Responsibilities:

- Inventory Counters
- Inventory Consistency
- Inventory Updates

This module owns:

```text
FlashSaleInventory
```

---

# Reservations Module

```text
reservations/

├── services/
├── repositories/
├── dto/
└── reservations.module.ts
```

Responsibilities:

- Inventory Reservation
- Reservation Expiration
- Reservation Confirmation
- Reservation Release

This is one of the most important modules in the system.

---

# Orders Module

```text
orders/

├── controllers/
├── services/
├── repositories/
├── dto/
└── orders.module.ts
```

Responsibilities:

- Order Creation
- Order Lifecycle
- Order Confirmation
- Order Cancellation

---

# Database Layer

```text
database/

├── prisma.service.ts
└── database.module.ts
```

Responsibilities:

- Prisma Client
- Database Connection
- Database Lifecycle

---

# Shared Components

```text
common/

├── exceptions/
├── filters/
├── guards/
├── interceptors/
├── decorators/
└── pipes/
```

Only reusable cross-module components belong here.

Business logic must stay inside feature modules.

---

# Configuration

```text
config/

├── app.config.ts
├── database.config.ts
└── validation.ts
```

Responsible for:

- Environment Variables
- Configuration Validation
- Application Settings

---

# Transaction Guidelines

All inventory-related operations must remain transactional.

Examples:

```text
Reserve Inventory
+
Create Reservation
+
Create Order
```

must succeed or fail together.

Use Prisma Transactions when consistency is required.

---

# Future Evolution

Current:

```text
Modular Monolith
```

Future:

```text
Modular Monolith
        ↓
Redis Optimization
        ↓
Background Workers
        ↓
Event-Driven Internal Architecture
        ↓
Optional Microservices
```

Do not optimize for future microservices during MVP development.

---

# AI Coding Rules

When generating code for this project:

1. Follow the folder structure defined in this document.
2. Generate code inside the appropriate module.
3. Keep controllers thin.
4. Place business logic inside services.
5. Keep simple Prisma queries in feature services; use repositories only when necessary.
6. Use DTO validation.
7. Prefer simplicity over abstraction.
8. Do not introduce CQRS.
9. Do not introduce Event Sourcing.
10. Do not introduce Microservices.
11. Do not create generic base repositories.
12. Explain architectural decisions when generating code.
