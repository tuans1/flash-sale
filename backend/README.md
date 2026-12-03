<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Development and test data

Seed data lives in [`prisma/seed/data.ts`](prisma/seed/data.ts). Every seeded account uses the password `Password123!`.

```bash
# start PostgreSQL and apply migrations first
$ docker compose -f .docker/docker-compose.yml up -d
$ pnpm run db:deploy

$ pnpm run db:seed     # upsert the dataset; safe to re-run, keeps other rows
$ pnpm run db:reset    # empty every table (schema and migration history kept)
$ pnpm run db:reseed   # reset + seed: database holds exactly the dataset
```

Seed and reset run only against `localhost`, `127.0.0.1` or `[::1]`, and never with `NODE_ENV=production`. For a disposable database on another host (e.g. a Docker service), set `SEED_ALLOW_REMOTE_DATABASE=true`.

| Data | Purpose |
| --- | --- |
| `alice@flash-sale.test` | Cart with three active products (normal flow) |
| `bob@flash-sale.test` | Cart holding an INACTIVE product (revalidation, delete restricted) |
| `carol@flash-sale.test` | Existing, empty cart |
| `dave@flash-sale.test` | No cart yet (lazy creation) |
| `erin@flash-sale.test` | Free item, most expensive item, quantity 10 |
| `loadtest-0001` … `loadtest-1000@flash-sale.test` | Concurrent sign-in / load tests, no carts |
| 12 products (`20000000-0000-4000-8000-0000000000NN`) | 10 ACTIVE (prices 0.00 – 3999.00, one without description), 2 INACTIVE |
| 10 campaigns (`30000000-0000-4000-8000-0000000000NN`) | Active, low stock, empty stock, scheduled, ended, cancelled, inactive product, not started, elapsed, draft |

Campaigns and their inventory are **created only when missing**. Re-running
`pnpm db:seed` does not replenish inventory or change existing campaign settings,
orders, or reservations. Use `pnpm db:reseed` only on a disposable database to
start those scenarios again. The active scenario has 100 units and a per-user
limit of 2; low stock has 3 units and a limit of 5. Campaigns 1–3 and 6–7/10 use
the 2020–2099 time window; 4/8 are in 2099–2100 and 5/9 are in 2019–2020.

## Phase 2 API

Apply migrations and seed first. Every route below requires
`Authorization: Bearer <accessToken>` from `POST /auth/login`.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/flash-sales` | Paginated seeded campaigns, product visibility and inventory counters |
| GET | `/flash-sales/:id` | Campaign details |
| POST | `/flash-sales/:id/purchase` | Body: `{ "quantity": 1 }`; creates a pending order and active reservation (201) |
| GET | `/orders` | Only the signed-in user's order history |
| GET | `/orders/:id` | Only the signed-in user's order; other users' IDs return 404 |

Lists return `{ items, total, page, pageSize }`; `page` defaults to 1 (maximum
1,000,000) and `pageSize` to 20 (maximum 100). Money fields are decimal strings,
for example `"199.99"`. A purchase response includes `id`, `flashSaleId`,
`status`, `totalAmount`, timestamps, one item with product name/price snapshots,
and `reservation: { id, quantity, status, expiresAt }`.

Purchasing checks ACTIVE campaign and product status, `startAt <= now < endAt`,
available stock, and the cumulative per-user limit (ACTIVE plus CONFIRMED
reservations). Invalid input returns 400, missing resources 404, and campaign,
stock or limit conflicts 409. Clients cannot supply a user ID, price or total.
Inventory changes, order/item creation and reservation creation commit or roll
back together. Carts are not involved.

## Phase 3 - Concurrency and Idempotency

Run `pnpm run db:deploy` before starting the updated backend. The migration adds
a nullable `orders.idempotency_key` and a unique `(user_id, idempotency_key)`
index; existing orders remain valid.

Purchase requests now accept an **optional** `Idempotency-Key` header:

```http
POST /flash-sales/<campaign-id>/purchase
Authorization: Bearer <accessToken>
Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{ "quantity": 1 }
```

- Keys are case-sensitive, 1–128 characters, using only ASCII letters, digits,
  `.`, `_`, `:`, or `-`. Invalid or empty keys return 400.
- Generate one key per intended purchase and keep it for every retry. A key is
  scoped to the authenticated user across all purchase campaigns.
- The same key, campaign and quantity return the same order (201), without
  reserving stock again, even if the campaign has ended or sold out.
- Reusing a committed key with a different campaign or quantity returns 409.
  Different users can use the same key independently.
- Replays return the persisted order's current representation, not a cached
  HTTP response. Keys have no TTL and remain associated with their orders.
- Failed/rolled-back purchases do not consume the key and can be retried.
- Omitting the header preserves the previous behavior: each request is a new
  purchase. **Do not automatically retry requests without a key.**

PostgreSQL transaction-scoped advisory locks serialize same-user/key requests
before campaign/stock checks, including across application instances. A unique
database index independently prevents duplicate keyed orders. The existing
conditional inventory update and cumulative-limit check remain in the same
READ COMMITTED transaction as order, item and reservation creation.

`pnpm exec vitest run --config vitest.config.e2e.ts test/orders.e2e-spec.ts`
runs the order/concurrency suite against the configured, migrated PostgreSQL
database. Tests create and clean up their own rows. Coverage includes 20
simultaneous same-key retries across two application instances, 24 buyers
competing for 10 units, concurrent cumulative limits, payload conflicts, key
validation and complete rollback/retry after reservation failure. These are
correctness tests, not the Phase 4 k6/1,000-request performance validation.

Boundaries at the end of Phase 3:

- Reservations record a 15-minute expiry, but no expiry/release worker runs yet
  (Phase 5). Elapsed ACTIVE reservations still hold stock and count toward limits.
- Confirmation/cancellation APIs, Redis, administration CRUD and load testing
  are not included in this phase. (Phase 4 adds Redis and load testing and
  replaces Prisma's default transaction timeouts, see below.)

## Phase 4 - Performance

Prerequisites: Node.js 24, pnpm and a running Docker Desktop using Linux
containers. Redis and k6 run through Compose; no Windows Redis or global k6
installation is needed.

```powershell
pnpm install
pnpm run tools:redis:up     # Redis is now required to start the backend
pnpm run tools:redis:check
pnpm run tools:k6 version
```

### Breaking and operational changes

- **`REDIS_URL` is required** (`redis://` or `rediss://`). The app pings Redis at
  startup and exits within a few seconds if it is unreachable. Once running,
  Redis failures **fail open**: rate limiting is skipped and campaign reads go
  to PostgreSQL (warnings are logged at most every 10 s). Redis never holds
  stock, orders or reservations; PostgreSQL stays the source of truth.
- e2e tests also need Redis (`pnpm run tools:redis:up`). They use the key prefix
  `flash-sale-e2e:`, disable the read cache and raise rate limits, except in
  `test/performance.e2e-spec.ts`, which tests Phase 4 behavior explicitly.
- New optional settings (defaults in [`.env.example`](.env.example)):

| Variable | Default | Effect |
| --- | --- | --- |
| `REDIS_KEY_PREFIX` | `flash-sale:` | Prefix of every Redis key (rate limits and cache) |
| `DATABASE_POOL_SIZE` | `10` | PostgreSQL connections per application instance |
| `FLASH_SALE_CACHE_TTL_MS` | `2000` | Read cache TTL for `GET /flash-sales[/:id]`; `0` disables it |
| `RATE_LIMIT_GLOBAL_LIMIT` | `100` | Requests per 60 s per user (per IP when anonymous), every route |
| `RATE_LIMIT_AUTH_LIMIT` | `10` | `POST /auth/login` + `/auth/register` combined per IP per 60 s |
| `RATE_LIMIT_PURCHASE_LIMIT` | `5` | Purchases per user per 10 s, across all campaigns |

### Rate limiting (HTTP 429)

Counters live in Redis, so limits are shared by every application instance.
Each limit is a fixed window (atomic Lua `INCR` + `PEXPIRE`); a client can send
up to twice the limit around a window boundary. Exceeding a limit returns:

```http
HTTP/1.1 429 Too Many Requests
Retry-After-auth: 60

{"statusCode":429,"message":"Too many requests, please retry later"}
```

Responses carry `X-RateLimit-Limit|Remaining|Reset` for the global limit and
`-auth` / `-purchase` suffixed variants for those limits; the retry header is
`Retry-After` for the global limit and `Retry-After-auth` /
`Retry-After-purchase` otherwise (seconds). Requests rejected with 401 by the
authentication guard are not counted. Retrying a keyed purchase after a 429 is
safe: rate-limited requests never reach the purchase transaction.

The client IP is the socket address: `trust proxy` is not configured, so behind
a reverse proxy every anonymous client shares the proxy's IP bucket.

### Campaign read cache

`GET /flash-sales` and `GET /flash-sales/:id` are cached in Redis per page/size
and per ID for `FLASH_SALE_CACHE_TTL_MS` (2 s), so inventory counters shown to
clients may lag by up to that long. 404s are not cached. **Purchases never read
the cache**: campaign status, time window and stock are always checked in
PostgreSQL, so a stale cache can only show outdated numbers, not oversell.

### Purchase transaction

The purchase stays one READ COMMITTED transaction (same API, status codes and
idempotency behavior as Phase 3), reordered to shorten the hot-row lock:

1. Idempotency-key advisory lock and replay (unchanged).
2. Campaign/product eligibility, quantity and total checks.
3. **Sold-out pre-check** on the snapshot read: rejects with 409 without any
   lock or write. It can only be stale towards "available" in this phase.
4. Order and item inserts, then the reservation insert, which now takes a
   per-user-and-campaign advisory lock before the cumulative-limit check
   (previously the inventory row lock serialized those checks).
5. **Conditional inventory update last**, so the shared inventory row is locked
   only for that update and the commit. It remains the authoritative stock check.

Lock order is always key lock → user/campaign lock → inventory row, which avoids
deadlocks. Transactions may wait up to 10 s for a pooled connection and run up to
10 s (Prisma defaults were 2 s / 5 s). Exceeding either returns **503**
(`Purchase could not be processed in time, please retry`) and commits nothing.

### 1,000-buyer load test

```powershell
pnpm run db:seed          # once: 1,000 loadtest users and the active campaign
pnpm run loadtest:reset   # before every run: restores campaign 30000000-…-0001 to 100 units
pnpm run build
# Every login comes from one IP, so raise these two limits for the test backend only:
$env:RATE_LIMIT_AUTH_LIMIT = '5000'; $env:RATE_LIMIT_GLOBAL_LIMIT = '5000'
$env:NODE_ENV = 'production'; node dist/main.js
# In another terminal:
pnpm run tools:k6:purchase
```

`loadtest:reset` deletes only that campaign's orders (with their items and
reservations) and refuses non-local databases like the seed scripts.
[`tools/k6/purchase.js`](tools/k6/purchase.js) logs in 1,000 buyers, opens their
connections during a 2 s warm-up, then fires 1,000 one-unit purchases at the
same instant, and retries each with the same `Idempotency-Key`. Thresholds:
at most 100 created, only 201/409 responses, every retry replays its first
outcome (same order ID), inventory consistent and sold out, purchase p95 < 10 s.
Override with `pnpm run tools:k6 run -e PURCHASE_P95_MS=5000 /scripts/purchase.js`
(also `BUYERS`, `STOCK`, `FLASH_SALE_ID`, `WARMUP_WINDOW_MS`).

Measured on a Windows developer machine (one Node process, pool 10, Docker
Desktop PostgreSQL/Redis), three consecutive runs:

| Metric | Result |
| --- | --- |
| Purchases created / rejected (409) / other | 100 / 900 / 0 in every run |
| Idempotency or inventory violations | 0 (final: 0 available, 100 reserved) |
| Purchase latency, first attempt | median 2.2–5.2 s, p95 3.0–6.8 s |
| Throughput of the burst | roughly 150–330 purchase requests/s (1,000 requests / slowest response) |

Bottleneck: the single Node.js process is CPU bound, not PostgreSQL locks. Without
contention a rejected purchase takes about 12 ms and a public route about 3 ms,
while a PostgreSQL round trip takes 0.4 ms; trying a pool of 20 showed no clear
gain. Scale out with more instances (rate limits are already shared through Redis).
Opening 1,000 new TCP connections at once caused `connection refused` from the
Windows host accept backlog, which is why the script warms connections first.

Known limitations: fixed-window limits; fail-open means no rate limiting while
Redis is down; no per-command Redis timeout (a connected but hung Redis can still
delay requests); concurrent cache misses all query PostgreSQL (no stampede
protection); once Phase 5 releases stock, the sold-out pre-check may rarely
return a false 409 for stock released a moment earlier.

### Tooling

`tools:redis:check` uses `REDIS_URL` from the process environment or `.env`
(default `redis://127.0.0.1:6379`). It verifies a real cache-manager/Keyv
write/read and TTL expiry using a random, short-lived key. It never flushes
Redis. Redis is bound to localhost, without authentication or persistence:
this configuration is for local development, not public deployment.

To check k6 HTTP connectivity, start the migrated backend with valid
`DATABASE_URL`, `JWT_SECRET` and `REDIS_URL`, then use another terminal:

```powershell
pnpm run tools:k6:smoke
# If the backend uses another port (also applies to tools:k6:purchase):
$env:K6_BASE_URL = 'http://host.docker.internal:3001'
pnpm run tools:k6:smoke
```

The smoke check makes one request to the public `/` route and requires HTTP
200. k6 runs in Docker, so its URL uses `host.docker.internal`, not `localhost`.

Rate limiting uses `@nestjs/throttler` with an in-repo Redis storage
([`src/rate-limit/redis-throttler.storage.ts`](src/rate-limit/redis-throttler.storage.ts))
on `@redis/client`; the community throttler Redis adapter is not used because
its published peer dependencies do not include Nest 12. The read cache uses
`@nestjs/cache-manager` with `@keyv/redis` on its own Redis connection, because
cache-manager closes its store on shutdown.

To stop only Redis without affecting PostgreSQL:

```powershell
docker compose -f .docker\docker-compose.yml stop redis
```

## Phase 5 - Order lifecycle and expiration

The authenticated owner can call `POST /orders/:id/confirm` (simulated payment)
or `POST /orders/:id/cancel`. Both return the current order with HTTP 200.
Repeating the same completed action is safe; a different terminal state returns
409 and another user's order returns 404. Confirmation after the reservation
deadline returns 409. Cancellation is allowed while an order remains PENDING,
even if its deadline has passed but the worker has not processed it yet.
Purchase idempotency replays the order's current state.

Confirmation moves reserved stock to sold; cancellation returns it to available.
Every five seconds, each running application instance scans up to 100 elapsed
ACTIVE reservations in expiry order and transitions them to EXPIRED, returning
their stock. An order row lock and one PostgreSQL transaction serialize
confirmation, cancellation and expiration across instances. Repeated work is
safe; a failed item is logged and retried after the scan wraps, and a failed
scan is retried at the next interval. PostgreSQL time determines eligibility.
The deadline is not a processing SLA: backlog, downtime and failures delay
release, and elapsed reservations continue to count against purchase limits
until processed. Existing overdue reservations are processed after startup.

Set `RESERVATION_EXPIRY_ENABLED=false` to disable the worker on an instance;
at least one running instance must keep it enabled. e2e tests disable automatic
scanning. The scheduled scan is intentionally used instead of a separate queue;
queue processing and dedicated retry/dead-letter management remain future work.
No new migration is required.

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

[Hướng dẫn kiểm thử backend Phase 1–5 bằng tiếng Việt](docs/testing/testing-guide.md): chuẩn bị dữ liệu, kiểm tra API, đối chiếu PostgreSQL và chạy các bài kiểm thử đồng thời.

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ pnpm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
