# Mẫu vận hành production

Tài liệu này mô tả các cơ chế production đã được triển khai và có thể xác minh trong mã nguồn backend. Nó không mô tả lại CRUD thông thường và không giả định các hạ tầng chưa có trong repository.

## Tổng quan hệ thống

Backend là một modular monolith NestJS với PostgreSQL làm nguồn dữ liệu duy nhất về tính đúng đắn. Redis hỗ trợ rate limiting và cache đọc public; nó không giữ state giao dịch của purchase, order hay inventory.

Các subsystem quan trọng:

- **Authentication và authorization:** JWT 15 phút, guard toàn cục, tải lại user cho mỗi request.
- **Flash sale:** kiểm tra trạng thái, thời gian và giới hạn mua.
- **Order và reservation:** tạo order, reservation và thay đổi inventory trong cùng transaction.
- **Inventory:** dùng điều kiện cập nhật số lượng thay vì trừ stock theo kiểu read-then-write.
- **Expiration worker:** quét reservation hết hạn theo batch, không dùng queue riêng.
- **Redis:** fixed-window rate limit, cache public, graceful fallback khi Redis lỗi.

Mối phụ thuộc chính:

```mermaid
flowchart LR
  Client --> API[NestJS API]
  API --> Auth[Authentication Guard]
  Auth --> Services[Feature Services]
  Services --> Prisma[Prisma]
  Prisma --> PostgreSQL[(PostgreSQL)]
  API --> Redis[(Redis)]
  Redis --> Limiter[Rate limit]
  Redis --> Cache[Flash sale cache]
  Worker[Expiration interval] --> Services
```

Mã nguồn tham chiếu:

- `src/app.module.ts`
- `src/main.ts`
- `src/database/prisma.service.ts`
- `src/redis/redis.module.ts`
- `prisma/schema.prisma`

## Vòng đời request

### Luồng purchase

Purchase xử lý tài nguyên tranh chấp cao; đây là luồng bất đồng bộ logic duy nhất đáng chú ý.

1. Global authentication guard xác thực JWT.
2. `OrdersController` validation:
   - flash sale ID phải là UUID;
   - body chỉ cho phép `quantity`;
   - `Idempotency-Key` tối đa 128 ký tự và chỉ chứa ký tự an toàn.
3. Purchase transaction lấy các lock theo thứ tự ổn định:
   - advisory lock theo `(user, idempotency key)`;
   - advisory lock theo `(user, flash sale)`;
   - row lock trên inventory do conditional update.
4. Transaction kiểm tra order đã tồn tại, replay hoặc xung đột payload.
5. Kiểm tra trạng thái flash sale, giới hạn, số tiền, stock và thời gian.
6. Tạo order/item snapshot, reservation và trừ inventory.
7. Nếu bất kỳ bước nào lỗi, toàn bộ transaction được rollback.

Tham chiếu:

- `src/orders/controllers/orders.controller.ts`
- `src/orders/dto/purchase.dto.ts`
- `src/orders/services/orders.service.ts`
- `src/reservations/services/reservations.service.ts`
- `src/inventory/services/inventory.service.ts`

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant P as PostgreSQL
  C->>A: POST /flash-sales/:id/purchase
  A->>A: Authenticate + validate
  A->>P: Begin transaction
  A->>P: Advisory lock by user + key
  A->>P: Find existing idempotent order
  alt Replay
    P-->>A: Existing order
    A-->>C: 200 order
  else New purchase
    A->>P: Lock user + campaign limit
    A->>P: Insert order/item/reservation
    A->>P: Conditional inventory update
    P-->>A: Commit
    A-->>C: 200 order
  end
```

### Luồng confirm/cancel

Mỗi transition lấy `FOR UPDATE` trên order trước, sau đó thay đổi:

- reservation;
- reservation counters;
- order status.

Các bước này nằm trong cùng một transaction. `CONFIRMED` chỉ được phép khi reservation còn active và database clock chưa vượt `expiresAt`.

Tham chiếu:

- `src/orders/services/orders.service.ts`
- `src/reservations/services/reservations.service.ts`
- `src/inventory/services/inventory.service.ts`

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED: confirm before expiresAt
  PENDING --> CANCELLED: cancel
  PENDING --> EXPIRED: worker sees expired reservation
  CONFIRMED --> [*]
  CANCELLED --> [*]
  EXPIRED --> [*]
```

## Xử lý concurrency

### Advisory locks

PostgreSQL advisory locks được dùng thay cho lock application-memory:

- Keyed purchase: hash của `purchase:userId:idempotencyKey`.
- Giới hạn mua theo user/campaign: hash của `purchase-limit:userId:flashSaleId`.

Transaction-scoped advisory lock vẫn giữ lock từ khi lấy đến commit/rollback. Do đó nhiều instance NodeJS đều phải tuân theo cùng một thứ tự khóa.

Ưu điểm:

- Chia sẻ lock giữa nhiều instance.
- Không phụ thuộc Redis.
- Giảm race khi thay đổi cộng dồn.

Hạn chế:

- Hash collision có thể làm unrelated requests chờ nhau.
- Lock là trạng thái PostgreSQL chứ không có queue sâu, timeout hay metrics riêng.
- Thứ tự lock không thể thay đổi tùy ý; code hiện tại thống nhất thứ tự key → per-user/campaign → inventory.

Tham chiếu:

- `src/orders/services/orders.service.ts`
- `src/reservations/services/reservations.service.ts`

### Conditional inventory update

Inventory không được trừ bằng `read quantity → write quantity`. Thay vào đó dùng `updateMany` với điều kiện `availableQuantity >= quantity`.

Nếu `count !== 1`, request trả `409 Insufficient flash sale inventory`. Cập nhật reserve và settle cũng dùng `updateMany` với điều kiện reserved quantity đủ.

Ưu điểm:

- Tránh oversell ngay cả khi transaction thấy state khác nhau.
- Kiểm tra tồn tại ở database, không tin vào cache.

Rủi ro còn lại:

- Mọi transaction timeout hoặc P2028 đều có thể buộc caller retry.
- Sold-out pre-check trong transaction chỉ là tối ưu; conditional update mới là safety check cuối.

Tham chiếu:

- `src/inventory/services/inventory.service.ts`

### Lock timeout và isolation

Purchase transaction cấu hình:

- `isolationLevel: ReadCommitted`;
- `maxWait: 10 giây`;
- `timeout: 10 giây`.

Prisma error `P2028` được chuyển thành HTTP `503` kèm thông báo gọi retry.

Tham chiếu:

- `src/orders/services/orders.service.ts`

### Không có optimistic locking

Project không dùng optimistic version field hay ETag. Nó sử dụng row lock/advisory lock và conditional update.

Lý do phù hợp:

- Purchase và inventory là write contention cao.
- PostgreSQL transaction có thể serialize update hiệu quả.

Trade-off:

- Client có thể gặp wait timeout thay vì retry không cần server.
- Không có cơ chế conflict version cho các update entity tổng quát.

## Idempotency

### Purchase

`Idempotency-Key` là tùy chọn. Nếu không có key, behavior unkeyed giữ nguyên.

Với key:

- Key được validate ở controller và database.
- Tính duy nhất `(userId, idempotencyKey)`.
- Trong transaction, advisory lock serialize replay.
- Payload khác campaign hoặc quantity cùng key trả `409`.
- Replay trả order đã lưu; không tạo order mới hay thay đổi inventory lần hai.
- Key không có TTL/cache.
- Nếu transaction rollback, order chưa commit nên retry có thể tạo purchase mới.

Database không lưu key của các order unkeyed: cột `idempotency_key` có thể NULL.

Tham chiếu:

- `src/orders/dto/purchase.dto.ts`
- `src/orders/controllers/orders.controller.ts`
- `src/orders/services/orders.service.ts`
- `prisma/schema.prisma`
- `prisma/migrations/20261130150000_purchase_idempotency/migration.sql`

### Duplicate transition

`confirm` hoặc `cancel` hai lần với cùng target được xem là thành công bằng cách trả lại order đang ở target. Transition sang status khác khi PENDING đã hết trả `409`.

Worker expire cũng kiểm tra order còn PENDING và reservation ACTIVE trước khi thay đổi state.

Tham chiếu:

- `src/orders/services/orders.service.ts`

## Event processing

Project hiện **không có event bus, webhook, queue hoặc streaming platform**.

Expiration được thực hiện bằng scheduled scan trong mỗi application instance. Không có:

- SNS/SQS/EventBridge/Kafka/RabbitMQ;
- message ack/retry/dead-letter;
- outbox hoặc change-data-capture;
- event deduplication store.

Trade-off:

- Đơn giản và không có infrastructure queue.
- Có thể lag khi backlog lớn hoặc worker bị outage.
- Không có delivery guarantee mạnh hơn database polling.

Tham chiếu:

- `src/orders/services/expiration.worker.ts`
- `src/orders/orders.module.ts`

## Chiến lược retry

### Transaction overload

Prisma P2028 được map thành `503`. Mục đích là caller biết có thể retry sau; không có automatic retry ở client/backend.

### Redis

Redis connection có reconnect backoff:

- disconnect không dùng offline queue;
- startup fail-fast sau vài lần thử;
- sau khi ready, reconnect strategy quay lại exponential-ish capping tại 2 giây.

Tham chiếu:

- `src/redis/redis.client.ts`
- `src/redis/redis.module.ts`

### Expiration worker

Worker chạy mỗi 5 giây và giữ một cursor trong process:

- quét tối đa 100 reservation đã hết hạn;
- với từng item, lỗi được log rồi worker tiếp tục item khác;
- cursor tiến đến item gần nhất đã xử lý;
- nếu không còn item, cursor reset;
- lần interval tiếp theo quét lại từ đầu.

Không có retry count, exponential backoff hay DLQ. Lỗi được retry bởi chu kỳ scheduled job tiếp theo.

Tham chiếu:

- `src/orders/services/expiration.worker.ts`

## Error handling

### HTTP exceptions

Services chủ động throw Nest exceptions:

- `409 Conflict`: sale không active, limit, stock thiếu, payload idempotency khác, transition không hợp lệ;
- `404 Not Found`: resource không tồn tại hoặc không thuộc user;
- `400 Bad Request`: input sai, tổng tiền vượt giới hạn;
- `503 Service Unavailable`: purchase transaction P2028;
- `401`: auth credential sai.

Unexpected database errors thường được propagate thành 500 ngoại trừ Prisma P2002/P2028 đã được map.

Tham chiếu:

- `src/orders/services/orders.service.ts`
- `src/users/services/users.service.ts`
- `src/auth/services/auth.service.ts`
- `src/orders/controllers/orders.controller.ts`

### Graceful degradation

Redis failure không làm purchase sai hoặc application chết sau startup:

- cache read fallback về PostgreSQL;
- cache write failure bỏ qua nhưng tiếp tục trả database result;
- rate limit fail-open.

PostgreSQL không có degradation/fallback: nó là source of truth và startup sẽ fail nếu không kết nối được.

Tham chiếu:

- `src/redis/redis.client.ts`
- `src/rate-limit/redis-throttler.storage.ts`
- `src/flash-sales/services/flash-sales.service.ts`
- `src/database/prisma.service.ts`

## Consistency và state management

### Database invariants

Migration SQL thêm các CHECK constraint:

- flash sale period hợp lệ;
- sale price và quantity dương;
- inventory không âm;
- tổng inventory bằng available + reserved + sold;
- order item subtotal khớp giá × quantity;
- reservation quantity dương;
- reservation expiration sau created time.

Unique constraints bảo vệ:

- email user;
- inventory một campaign;
- `(user, idempotencyKey)`;
- 1 reservation trên mỗi order;
- composite identity reservation → order.

Tham chiếu:

- `prisma/migrations/20261130140000_order_flow/migration.sql`
- `prisma/migrations/20261130150000_purchase_idempotency/migration.sql`

### State transition

Order và reservation có enum trạng thái; transition không được thực hiện bằng ETag hoặc workflow engine. Code hiện tại enforce:

- order PENDING mới có thể confirm/cancel/expire;
- reservation phải ACTIVE;
- confirm/cancel/expire giữ thứ tự update trong cùng transaction;
- database clock quyết định reservation đã hết hạn hay chưa.

## Observability

Backend hiện có NestJS `Logger` cho:

- transaction P2028;
- resolution của purchase;
- cache/Redis outage;
- reservation expiry failures;
- order transition resolution.

Không có xác nhận trong repository về:

- correlation/request ID;
- structured JSON logging;
- metrics endpoint;
- distributed tracing;
- alert rule;
- integration NestJS Observe trong `AppModule`.

AGENTS.md chỉ nêu rằng NestJS Observe là công cụ production được khuyến nghị, nhưng `ObserveModule` chưa được đăng ký trong `src/app.module.ts`.

Rủi ro vận hành:

- log thiếu trace xuyên request khó theo dõi incident;
- không có counter/latency/rate-limit metrics tự động;
- worker retry chỉ được quan sát qua log.

Tham chiếu:

- `src/orders/services/orders.service.ts`
- `src/orders/services/expiration.worker.ts`
- `src/rate-limit/redis-throttler.storage.ts`
- `src/flash-sales/services/flash-sales.service.ts`
- `src/app.module.ts`

## Security

Các cơ chế đã triển khai:

- Global JWT guard, routes public được opt-in bằng `@Public()`;
- JWT HS256, TTL 15 phút, không refresh token;
- provider tải user từ database cho mỗi request;
- bcrypt cost 12;
- login chạy dummy bcrypt khi user không tồn tại để giảm timing difference;
- unknown email và wrong password trả cùng response;
- strict Zod object validation;
- UUID validation;
- identity trong order queries luôn theo `@CurrentUser('id')`;
- password hash không được select/serialize trừ login verification;
- env secrets fail startup nếu thiếu hoặc không hợp lệ;
- JWT tối thiểu 32 byte;
- database, Redis, cache rate limit config được validate.

Các rủi ro/gap đã biết:

- Không có RBAC.
- Access token không thể revoke trước khi hết hạn.
- Register 409 có thể reveal email đã tồn tại.
- Không có audit log.
- Không có refresh-token rotation.

Tham chiếu:

- `src/app.module.ts`
- `src/auth/controllers/auth.controller.ts`
- `src/auth/services/auth.service.ts`
- `src/auth/services/password.service.ts`
- `src/auth/providers/jwt-auth.provider.ts`
- `src/users/services/users.service.ts`
- `src/config/env.validation.ts`

## Scalability

### Horizontal scaling

Advisory lock và rate limit state đều nằm trong hạ tầng PostgreSQL/Redis nên không bị giới hạn bởi memory của một process.

### Stateless app

HTTP app không lưu:

- purchase lock state;
- inventory state;
- order state;
- rate-limit counters;
- in-flight idempotency state.

Worker chỉ lưu cursor trong memory; cursor không là source of truth. Nếu instance restart, interval quét lại toàn bộ reservation ACTIVE quá hạn.

### Caching

Public flash-sale list/detail có read-through cache với TTL configurable. Cache lùi/counter có thể stale. Purchase luôn đọc PostgreSQL.

### Batch processing

Expiration scan giới hạn 100 bản ghi mỗi batch và cursor `(expiresAt, id)` để tiến không lặp vô hạn.

### Load shedding

Purchase có transaction pool wait và timeout để không giữ request/connection quá lâu. Global, auth và purchase limits giới hạn traffic.

Tham chiếu:

- `src/rate-limit/rate-limit.module.ts`
- `src/flash-sales/services/flash-sales.service.ts`
- `src/orders/services/expiration.worker.ts`

## Infrastructure integration

### PostgreSQL

- Prisma adapter `@prisma/adapter-pg`;
- pool size configurable;
- startup chạy `SELECT 1`;
- shutdown disconnect sau HTTP server close.

### Redis

- shared Redis client cho throttling;
- cache client riêng cho cache-manager;
- startup ping Redis;
- commands fail immediately sau disconnect;
- Redis không tham gia purchase decision.

### Không có external API

Project không tích hợp payment gateway, shipping provider, email hoặc object storage.

Tham chiếu:

- `src/database/prisma.service.ts`
- `src/database/database.module.ts`
- `src/redis/redis.module.ts`
- `src/flash-sales/flash-sales.module.ts`

## Bài học production

### Tránh oversell bằng conditional update

Problem: hai transaction có thể đọc cùng stock rồi trừ vượt số lượng thực.

Implementation: `updateMany` yêu cầu `availableQuantity >= quantity` và kiểm tra `count === 1`.

Code locations:

- `src/inventory/services/inventory.service.ts`

Advantages:

- Stock safety nằm trong database;
- không phụ thuộc Redis cache.

Potential risks:

- Hot row có thể trở thành bottleneck;
- timeout transaction làm caller retry nhiều lần.

When to use:

- Inventory/count atomic cao.

When not to use:

- Resource không cần decrement đúng tuyệt đối hoặc không chịu contention cao.

### Idempotency gắn với persisted order

Problem: duplicate HTTP request có thể tạo nhiều order và reserve stock nhiều lần.

Implementation: unique `(userId, idempotencyKey)`, advisory lock, lookup trước khi tạo.

Code locations:

- `src/orders/services/orders.service.ts`
- `prisma/migrations/20261130150000_purchase_idempotency/migration.sql`

Advantages:

- Không có commit/cache gap;
- replay map persisted order.

Potential risks:

- Key cần được caller quản lý;
- đổi payload cùng key bị từ chối.

When to use:

- Mutating request có thể retry hoặc duplicate.

When not to use:

- Request vốn không gây tác dụng ngoài hoặc payload không cần deduplicate.

### Advisory locks cho state theo user/campaign

Problem: cumulative purchase limit có thể bị race nếu chỉ aggregate reservation rồi insert.

Implementation: transaction lock trên namespace `purchase-limit:userId:flashSaleId`, sau đó aggregate ACTIVE/CONFIRMED quantity.

Code locations:

- `src/reservations/services/reservations.service.ts`

Advantages:

- Không giữ inventory hot-row chỉ để enforce per-user limit.

Potential risks:

- Lock collision có thể serialize các key khác nhau.
- Lock state không có metrics riêng.

When to use:

- Muốn serialize một nhóm logical record xuyên nhiều instances.

When not to use:

- Có thể enforce trực tiếp bằng constraint hoặc aggregate cập nhật độc lập.

### Fail-open cho Redis

Problem: Redis outage không được làm toàn bộ purchase/API unavailable.

Implementation: cache và rate limiter bắt lỗi Redis và fallback.

Code locations:

- `src/rate-limit/redis-throttler.storage.ts`
- `src/flash-sales/services/flash-sales.service.ts`
- `src/redis/redis.client.ts`

Advantages:

- Availability tốt hơn.
- Inventory correctness không phụ thuộc Redis.

Potential risks:

- Trong Redis outage, abuse có thể tăng;
- Public read có thể chịu thêm load PostgreSQL.

When to use:

- Redis chỉ là optimization/control plane.

When not to use:

- Redis là source of truth bắt buộc.

### Atomic Lua fixed-window rate limit

Problem: nhiều instance cùng tăng counter có thể race hoặc block key lệch nhau.

Implementation: Lua script kiểm tra block key rồi `INCR` và đặt TTL atomically.

Code locations:

- `src/rate-limit/redis-throttler.storage.ts`
- `src/rate-limit/rate-limit.module.ts`

Advantages:

- Một quyết định nhất quán trên nhiều app instances.
- Fixed window dễ vận hành.

Potential risks:

- Fixed window có burst ở ranh giới TTL;
- Redis hash tag quan trọng để cluster slot; code đã đặt block/hits cùng slot.

When to use:

- Cần distributed fixed-window rate limit.

When not to use:

- Cần smooth distributed rate limit hoặc fairness phức tạp hơn.

### Transaction-all-in cho purchase/lifecycle

Problem: order, reservation và inventory có thể rơi vào state không cân bằng.

Implementation: Prisma interactive transaction commit/rollback toàn bộ.

Code locations:

- `src/orders/services/orders.service.ts`
- `src/reservations/services/reservations.service.ts`
- `src/inventory/services/inventory.service.ts`

Advantages:

- Consistency mạnh.
- Locks và writes trở thành một unit.

Potential risks:

- Giữ lock lâu làm hot-row bottleneck;
- timeout có thể làm transient failure.

When to use:

- Một domain state phải thay đổi đồng thời.

When not to use:

- Cross-service distributed transaction đã thật sự cần hoặc use-case cho phép eventual consistency.

## Architecture diagrams

### Kiến trúc hệ thống

```mermaid
flowchart TB
  subgraph App[NestJS Modular Monolith]
    Auth[Auth]
    Users[Users]
    FlashSales[Flash Sales]
    Orders[Orders]
    Reservations[Reservations]
    Inventory[Inventory]
  end

  Client --> Guard[Global JWT + Rate Limit]
  Guard --> App
  FlashSales --> Cache[(Redis Cache)]
  Guard --> Limiter[(Redis Throttler)]
  App --> Prisma[(Prisma)]
  Prisma --> Postgres[(PostgreSQL)]
  Interval[Scheduled Expiration] --> Orders
```

### Luồng processing purchase

```mermaid
flowchart TD
  Request[Purchase request] --> Validation[JWT + Zod validation]
  Validation --> Tx[Begin PostgreSQL transaction]
  Tx --> KeyLock[Advisory lock user + key]
  KeyLock --> Replay{Existing order?}
  Replay -->|Yes| Compare{Same campaign + quantity?}
  Compare -->|Yes| Return[Return existing order]
  Compare -->|No| Conflict[409 conflict]
  Replay -->|No| Eligibility[Validate campaign + product]
  Eligibility --> LimitLock[Advisory lock user + campaign]
  LimitLock --> ReserveCreate[Create order/item/reservation]
  ReserveCreate --> StockUpdate[Conditional stock update]
  StockUpdate -->|Success| Commit[Commit]
  StockUpdate -->|Failed| Rollback[Rollback]
  Commit --> Response[200 order]
```

### Luồng xử lý expiration

```mermaid
flowchart LR
  Schedule[Interval 5 giây] --> Batch[Clock + query 100 expired reservations]
  Batch --> Each[For each reservation]
  Each --> Lock[Lock order row]
  Lock --> Recheck{PENDING + ACTIVE + expired?}
  Recheck -->|Yes| Tx[Reservation + inventory + order transaction]
  Recheck -->|No| Skip[Skip]
  Tx --> Log[Log only on failure]
  Skip --> Next[Next item]
  Log --> Next
  Next --> NextBatch[Cursor + next interval]
```

## Tóm tắt

Top 10 mẫu production quan trọng, xếp theo mức thực tiễn:

1. **PostgreSQL là source of truth:** mọi purchase và lifecycle state đều có transaction và constraint.
2. **Conditional inventory update:** bảo vệ oversell ngay tại database.
3. **Idempotency key gắn persisted order:** duplicate purchase có thể replay an toàn.
4. **Advisory lock theo domain:** serialize keyed purchase và per-user campaign limit giữa instances.
5. **Atomic Redis Lua rate limit:** distributed fixed-window limit.
6. **Redis fail-open:** cache/rate limit mất không làm sai inventory hoặc purchase.
7. **Purchase transaction timeout:** P2028 trở thành 503 thay vì giữ request vô hạn.
8. **Order-row locking cho lifecycle:** confirm/cancel/expire an toàn với worker đồng thời.
9. **Database constraints:** inventory balance, subtotal và format key được bảo vệ ở storage.
10. **Scheduled batch expiration với bounded backlog:** không cần queue riêng nhưng vẫn retry theo chu kỳ.
