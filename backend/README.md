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

Current boundaries:

- Reservations record a 15-minute expiry, but no expiry/release worker runs yet
  (Phase 5). Elapsed ACTIVE reservations still hold stock and count toward limits.
- Confirmation/cancellation APIs, Redis, administration CRUD and load testing
  are not included in this phase. Transactions retain Prisma's default pool-wait
  and execution timeouts; this phase does not promise unlimited retry throughput.

## Phase 4 preparation (tooling only)

Prerequisites: Node.js 24, pnpm and a running Docker Desktop using Linux
containers. Redis and k6 run through Compose; no Windows Redis or global k6
installation is needed.

```powershell
pnpm install
pnpm run tools:redis:up
pnpm run tools:redis:check
pnpm run tools:k6 version
```

`tools:redis:check` uses `REDIS_URL` from the process environment or `.env`
(default `redis://127.0.0.1:6379`). It verifies a real cache-manager/Keyv
write/read and TTL expiry using a random, short-lived key. It never flushes
Redis. Redis is bound to localhost, without authentication or persistence:
this configuration is for local development, not public deployment.

To check k6 HTTP connectivity, start the migrated backend with valid
`DATABASE_URL` and `JWT_SECRET`, then use another terminal:

```powershell
pnpm run tools:k6:smoke
# If the backend uses another port:
$env:K6_BASE_URL = 'http://host.docker.internal:3001'
pnpm run tools:k6:smoke
```

The smoke check makes one request to the public `/` route and requires HTTP
200. k6 runs in Docker, so its URL uses `host.docker.internal`, not `localhost`.
This is not the 1,000-buyer load test.

Installed building blocks: `@nestjs/throttler`, `@nestjs/cache-manager`,
`cache-manager`, `keyv` and `@keyv/redis`. Keyv and its Redis adapter use matching
v5 releases. No cache interceptor, rate-limit guard or Redis dependency has
been registered in the application yet; Phase 3 behavior is unchanged.
The community throttler Redis adapter is not installed because its published
peer dependencies do not include Nest 12. Shared rate-limit storage, query
optimization and purchase load scenarios still belong to Phase 4.

To stop only Redis without affecting PostgreSQL:

```powershell
docker compose -f .docker\docker-compose.yml stop redis
```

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
