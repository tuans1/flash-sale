# Xem danh sách và chi tiết flash sale

## Feature giải quyết vấn đề gì?

Feature cung cấp public data để client xem:

- danh sách campaign;
- chi tiết một campaign;
- sale price;
- thời gian bắt đầu/kết thúc;
- trạng thái;
- giới hạn mua;
- thông tin product;
- số lượng total/available/reserved/sold.

Các route này không tham gia quyết định inventory cho purchase. Purchase luôn đọc PostgreSQL mới nhất thay vì cache.

## Entry points

- `GET /flash-sales?page=1&pageSize=20`
- `GET /flash-sales/:id`

Mã nguồn:

- Controller: `../../src/flash-sales/controllers/flash-sales.controller.ts`
- Service: `../../src/flash-sales/services/flash-sales.service.ts`
- Module/cache: `../../src/flash-sales/flash-sales.module.ts`
- Response mapping: `../../src/flash-sales/dto/flash-sale-response.dto.ts`

## Danh sách

### Happy path

1. Query pagination được validate:
   - `page` từ 1 đến 1.000.000;
   - `pageSize` từ 1 đến 100.
2. Cache key là `flash-sales:list:<page>:<pageSize>`.
3. Nếu cache có data, trả luôn.
4. Nếu miss, query PostgreSQL cho:
   - danh sách campaign;
   - tổng số campaign.
5. Result được ghi lại vào Redis với TTL.

Thứ tự danh sách là `startAt DESC`, sau đó `id DESC`.

### Chi tiết

Cache key là `flash-sales:detail:<id>`. Payload chi tiết dùng một Prisma `select` có product và inventory cùng một query phía persistence.

Sale price là Prisma Decimal. Response mapping dùng `toFixed(2)` để không expose số thập phân từ floating point.

## Cache behavior

```mermaid
flowchart TD
  Read[Flash sale read] --> Disabled{TTL = 0?}
  Disabled -->|Yes| DB1[Load PostgreSQL]
  Disabled -->|No| RedisGet{Redis hit?}
  RedisGet -->|Hit| Response1[Return cached DTO]
  RedisGet -->|Miss| DB2[Load PostgreSQL]
  DB2 --> RedisSet{Write cache success?}
  RedisSet -->|Yes| Response2[Return DB result]
  RedisSet -->|No| Log[Log cache warning]
  RedisGet -->|Redis read error| Log
  Log --> DB3[Fallback PostgreSQL]
  DB3 --> Response2
  DB1 --> Response2
```

Nếu cache read/write gặp lỗi, service fallback về PostgreSQL và ghi warning. 404 không được cache vì function load thất bại trước khi cache set.

`FLASH_SALE_CACHE_TTL_MS` là 0 thì cache bị disable hoàn toàn.

## Stale data có intentional không?

Có. Cache có thể lag tối đa TTL theo cấu hình. Đặc biệt inventory counter trong cache có thể stale sau một purchase.

Ví dụ performance test đã chứng minh: sau khi database inventory đổi từ 10 xuống 0, một request read có thể vẫn nhận 10 trong TTL.

Đây là trade-off có chủ ý:

- catalog read được phục vụ nhanh;
- purchase không được dùng cache inventory;
- purchase luôn gọi `findForPurchase(tx, id)` và đọc sale/inventory trong transaction PostgreSQL.

## Happy path và failure

| Tình huống | Response |
|---|---|
| Cache hit | Trả cached payload |
| Cache miss | Query DB, set cache, trả payload |
| Redis unavailable | Query DB, bỏ qua cache write/read |
| Unknown detail ID | `404 Flash sale not found` |
| Invalid UUID | `400` từ Zod |
| Invalid pagination | `400` từ pagination schema |

## Production lessons

- Read-through cache là hợp lý cho campaign public read.
- Cache không được dùng để quyết định stock.
- Cache TTL cần được hiểu là chấp nhận stale view.
- Tách Redis cache khỏi Redis throttler cũng giúp cache shutdown không ảnh hưởng shared limiter.

## Mã nguồn liên quan

- `../../src/flash-sales/controllers/flash-sales.controller.ts`
- `../../src/flash-sales/services/flash-sales.service.ts`
- `../../src/flash-sales/flash-sales.module.ts`
- `../../src/flash-sales/dto/flash-sale-response.dto.ts`
- `../../src/redis/redis.client.ts`
