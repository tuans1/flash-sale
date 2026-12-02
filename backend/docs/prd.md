# Flash Sale E-commerce

## 1. Project Overview

### Goal

Build a personal e-commerce project to learn:

- Backend architecture
- Database design
- Order processing
- Inventory management
- High-concurrency handling
- System performance optimization

The primary objective is not to build a complete e-commerce platform, but to understand how a flash sale system can safely handle many concurrent purchase requests while maintaining inventory consistency and preventing overselling.

---

### Tech Stack

#### Backend

- NestJS
- TypeScript

#### Database

- PostgreSQL

#### ORM

- Prisma

#### Cache & Coordination

- Redis

#### Frontend (Optional)

- Next.js

#### Performance Testing

- k6

#### Infrastructure

- Docker Compose

---

## 2. Core Features

### Authentication

- User registration
- User login
- JWT authentication
- Basic authorization

Authentication exists mainly to identify users and support realistic ordering scenarios.

---

### Product Catalog

- Browse products
- View product details
- Support participation in flash sale campaigns

Product data is provided by development/test seed data. Product creation,
editing, and deletion APIs are out of scope. Cart and CartItem data may also be
seeded for test scenarios; cart APIs and CRUD are not required. The flash sale
purchase flow does not depend on a cart.

---

### Flash Sale Campaign

Development/test seed data will define campaigns, their start and end times,
sale prices, inventory, and maximum quantity per user. Campaign administration
and inventory CRUD APIs are out of scope. Extend the seed when the corresponding
tables are implemented. Phase 2 now seeds ten campaign/inventory scenarios;
orders and reservations are created by the purchase flow.

Only active campaigns can accept purchase requests.

---

### Order Management

Users can purchase products from active flash sale campaigns.

Order lifecycle:

- PENDING
- CONFIRMED
- CANCELLED
- EXPIRED

Users can:

- View order history
- View order details

---

### Inventory Management

Track:

- Total inventory
- Reserved inventory
- Available inventory

Requirements:

- Inventory must never become negative
- Inventory must remain consistent during concurrent requests
- Reserved inventory must be released when reservation expires or order is cancelled

---

## 3. Flash Sale Scenario

### Initial Scenario

A flash sale campaign:

- Inventory: 100 units

Users:

- 1,000 concurrent users

Expected behavior:

- System processes requests concurrently
- No overselling
- Inventory remains consistent

---

### Business Rules

1. User can purchase only during an active campaign.
2. Quantity must be greater than zero.
3. Quantity cannot exceed campaign purchase limit.
4. Inventory must be reserved before creating an order.
5. Successful reservation creates a pending order.
6. Failed reservation must not create an order.
7. Inventory must not be reserved multiple times for the same order.
8. Reservation must be released when order becomes CANCELLED or EXPIRED.
9. Duplicate requests using the same idempotency key must not create duplicate orders.

---

## 4. Concurrency and Consistency Requirements

The system must guarantee:

### Inventory Safety

- Inventory must never become negative.
- Reserved inventory must never exceed available inventory.
- Successful reservations must never exceed campaign inventory.
- Overselling must never occur.

### Order Safety

- Duplicate requests must not create duplicate orders.
- Repeated retries must remain idempotent.
- Reservation release must occur at most once.

### Data Consistency

PostgreSQL is the source of truth.

Redis may improve performance, but Redis failures or cache inconsistency must not cause inventory corruption or overselling.

---

## 5. Initial Load Test

### Scenario

Flash Sale Inventory:

- 100 units

Concurrent Requests:

- 1,000 users

Purchase Quantity:

- 1 unit per user

### Expected Result

- Maximum successful reservations: 100
- Remaining inventory: 0
- Inventory never negative
- No more than 100 successful orders
- Failed requests return predictable business errors
- Duplicate retries do not create duplicate orders

---

## 6. Order Lifecycle

### Purchase Flow

1. User submits purchase request.
2. System validates campaign status.
3. System validates quantity.
4. System attempts inventory reservation.
5. Reservation succeeds:
   - Create order
   - Set status = PENDING
6. Reservation fails:
   - Return business error
7. Pending order becomes:
   - CONFIRMED
   - CANCELLED
   - EXPIRED

---

### Order Status Definition

#### PENDING

Inventory reserved.
Awaiting payment confirmation or order completion.

#### CONFIRMED

Order successfully completed.

#### CANCELLED

Order cancelled manually.
Reserved inventory released.

#### EXPIRED

Order timeout reached.
Reserved inventory released.

---

## 7. Redis Usage

Redis may be introduced gradually for:

- Product caching
- Flash sale caching
- Rate limiting
- Inventory reservation optimization
- Distributed locking
- Queue coordination

Redis must never be the only source of truth for inventory correctness.

Any Redis-based optimization must be validated using load testing.

---

## 8. Non-Functional Requirements

### Reliability

- No inventory corruption
- No order duplication
- Safe retry behavior
- Safe handling of temporary failures

### Performance

- Support large numbers of concurrent requests
- Measure throughput
- Measure latency
- Measure error rates
- Identify and document bottlenecks

### Observability

Log:

- Order creation
- Inventory reservation
- Inventory release
- Order confirmation
- Order cancellation

Metrics:

- Request latency
- Error rate
- Reservation success rate
- Reservation failure rate

---

## 9. Out of Scope

The initial version does not include:

- Real payment gateways
- Shipping and delivery
- Coupons
- Discount codes
- Product reviews
- Product ratings
- Product variants
- Multi-vendor marketplace
- Recommendation engines
- Microservices architecture
- Kubernetes
- Product creation, update, and deletion APIs
- Cart APIs and campaign/inventory administration APIs

---

## 10. Development Roadmap

### Phase 1 - Foundation

- Authentication
- User module
- Seeded products, carts, and cart items; product reads where needed
- Development/test seed and reset workflow
- PostgreSQL
- Prisma

### Phase 2 - Order Flow

- Order creation
- Inventory management
- Flash sale campaign validation and seeded campaign/inventory scenarios
- Purchase API

Implemented: authenticated campaign reads, `POST /flash-sales/:id/purchase`,
and owner-scoped order history/details. See the [API and current boundaries](../README.md#phase-2-api).
Purchases use a PostgreSQL transaction and a conditional inventory update as a
correctness baseline. Recording reservation expiry does not introduce the
Phase 5 worker.

### Phase 3 - Concurrency

- Atomic inventory reservation
- Transaction handling
- Idempotency
- Concurrent purchase testing

Implemented: optional `Idempotency-Key` on purchase, database-enforced per-user
key uniqueness, cross-instance transaction-scoped deduplication and 409 on
same-key/different-payload reuse. Existing unkeyed requests remain independent.
Real PostgreSQL tests cover retries across two application instances,
overselling prevention, cumulative user limits and rollback/retry. See the
[Phase 3 API contract and limits](../README.md#phase-3---concurrency-and-idempotency).
The 1,000-request performance target was validated in Phase 4.

### Phase 4 - Performance

- Redis integration
- Query optimization
- Rate limiting
- k6 load testing

Implemented: required Redis with fail-open behavior after startup, Redis-backed
rate limits shared across instances (global, auth, purchase; 429 with
`Retry-After-*`), a 2-second Redis read cache for campaign reads only, a
purchase transaction that locks the inventory row last and rejects sold-out
requests without writes, configurable pool size and 10-second transaction
limits (503 on timeout). A k6 test of 1,000 buyers for 100 units, with
idempotent retries, produced 100 orders, 900 business 409s and no errors. See
[Phase 4 results, bottlenecks and limits](../README.md#phase-4---performance).

### Phase 5 - Advanced Processing

- Reservation expiration and scheduled background worker
- Idempotent confirmation, cancellation and expiry transitions
- Retry of failed work on a later scan

The scheduled PostgreSQL scan replaces a separate queue for this iteration;
queue processing and dedicated retry/dead-letter management remain future work.
See the [Phase 5 API and operational boundaries](../README.md#phase-5---order-lifecycle-and-expiration).

### Phase 6 - Production Readiness

- Monitoring
- Logging
- Docker deployment
- CI/CD
- Security improvements

---

## 11. Success Criteria

The project is considered successful when:

1. Flash sale purchase flow works end-to-end.
2. 1,000 concurrent requests against 100 inventory units do not cause overselling.
3. Inventory never becomes negative.
4. Duplicate requests do not create duplicate orders.
5. Inventory is correctly released after expiration or cancellation.
6. Load testing produces measurable throughput, latency, and error-rate metrics.
7. Bottlenecks and optimization decisions are documented.
8. The application can be started locally using Docker Compose and tested repeatedly.
