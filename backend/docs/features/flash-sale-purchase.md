# Mua flash sale

## Feature giải quyết vấn đề gì?

Purchase là feature có mức tranh chấp cao nhất. Nó phải đồng thời bảo đảm:

- không oversell;
- không tạo hai order từ một retry;
- không vượt giới hạn mua theo user/campaign;
- không mua ngoài thời gian campaign;
- order, item, reservation và inventory luôn thay đổi đồng thời;
- retry sau khi transaction lỗi không làm key bị consume sai.

## Entry points

- `POST /flash-sales/:id/purchase`
- Header: `Idempotency-Key` tùy chọn
- Body: `{ "quantity": number }`

Mã nguồn:

- `../../src/orders/controllers/orders.controller.ts`
- `../../src/orders/services/orders.service.ts`
- `../../src/orders/dto/purchase.dto.ts`
- `../../src/reservations/services/reservations.service.ts`
- `../../src/inventory/services/inventory.service.ts`
- `../../prisma/schema.prisma`

## Validation trước service

Controller require:

- JWT hợp lệ nhờ global guard;
- flash sale ID là UUID;
- body là strict object;
- `quantity` là integer dương;
- `Idempotency-Key` nếu có phải dài 1-128 ký tự và chỉ dùng ký tự `[A-Za-z0-9._:-]`.

Phần quantity lớn nhất được giới hạn ở `2147483647`, còn business limit thực tế là `maxQuantityPerUser` của campaign.

## Happy path

1. Global rate limit kiểm tra purchase policy.
2. Controller lấy user ID từ JWT claim, không tin quantity identity trong body.
3. Nếu có idempotency key, transaction lấy advisory lock theo key và user.
4. Nếu order với key đã tồn tại:
   - replay nếu campaign và quantity vẫn trùng;
   - trả `409` nếu payload khác.
5. Transaction load campaign, product và inventory trực tiếp từ PostgreSQL.
6. Kiểm tra:
   - campaign `ACTIVE`;
   - `startAt <= now < endAt`;
   - product `ACTIVE`;
   - quantity không vượt campaign limit;
   - total amount không vượt `9999999999.99`.
7. Lock giới hạn mua theo `(user, flash sale)`.
8. Aggregate quantity ACTIVE/CONFIRMED đã có của user.
9. Tạo order và order item snapshot.
10. Tạo reservation ACTIVE với TTL 15 phút.
11. Conditional update inventory: `availableQuantity >= quantity`.
12. Commit transaction.
13. Trả order status `PENDING`, inventory reservation ACTIVE.

```mermaid
sequenceDiagram
  participant C as Client
  participant RL as Redis rate limit
  participant API as Orders controller
  participant TX as PostgreSQL transaction
  participant I as Inventory row
  C->>RL: POST purchase
  RL-->>API: Allowed
  API->>TX: Begin
  API->>TX: Lock purchase:user:key
  TX->>TX: Find existing keyed order
  alt Replay
    TX-->>API: Existing order
  else New
    TX->>TX: Validate sale + limit
    TX->>TX: Lock purchase-limit:user:sale
    TX->>TX: Create order + item
    TX->>TX: Create reservation
    TX->>I: UPDATE inventory WHERE available >= quantity
    I-->>TX: count 1
  end
  TX-->>API: Commit
  API-->>C: 201 PENDING order
```

## Làm sao tránh oversell?

Có một pre-check cho `availableQuantity`, nhưng safety check cuối là:

```ts
updateMany({
  where: { flashSaleId, availableQuantity: { gte: quantity } },
  data: {
    availableQuantity: { decrement: quantity },
    reservedQuantity: { increment: quantity },
  },
})
```

Nếu `count !== 1`, transaction throw `409`.

Vì condition nằm trong SQL/transaction tại database, hai buyer không thể cùng biến một campaign thành stock âm.

## Làm sao tránh duplicate purchase?

Với idempotency key:

1. Advisory lock serialize retry trên cùng `(user, key)`.
2. Database unique index `(userId, idempotencyKey)` chống duplicate insert.
3. Transaction lookup order có key.
4. Replay cùng campaign/quantity trả order hiện tại.
5. Campaign/quantity khác key trả `409`.

Key không có TTL. Replay được thực hiện bằng persisted order, không qua Redis cache.

Không có key: duplicate request vẫn có thể tạo nhiều order. Đây là behavior cố ý được giữ để preserve unkeyed purchase.

## Purchase limit

`ReservationsService.create()` lấy advisory lock theo `(user, flash sale)` rồi aggregate:

- reservation `ACTIVE`;
- reservation `CONFIRMED`.

Nếu tổng cộng quantity cộng request vượt `maxQuantityPerUser`, transaction throw `409`.

CANCELLED và EXPIRED reservation không được tính trong aggregate. Sau khi cancel/expire, user có thể mua lại.

## Snapshot price và product

Order item lưu:

- `productNameSnapshot`;
- `unitPriceSnapshot`;
- `subtotal`.

Nếu product name/price thay đổi sau purchase, order detail vẫn giữ giá trị tại thời điểm purchase.

## Tính atomic

Một transaction bao gồm:

- order;
- order item;
- reservation;
- inventory counters.

Nếu bất kỳ bước nào throw:

- toàn bộ thay đổi đều rollback;
- advisory locks được thả;
- idempotency key chưa từng được commit không bị consume.

## Timeouts và overload

Purchase transaction dùng:

- READ COMMITTED;
- `maxWait: 10 giây`;
- `timeout: 10 giây`.

Nếu Prisma trả `P2028`, service trả `503 Purchase could not be processed in time, please retry`.

Mục đích là retry-safe: request chưa biết chắc kết quả thì có thể gửi lại với cùng key. Nếu transaction đã commit nhưng response bị mất, replay cùng key trả order đã tồn tại.

## Failure matrix

| Tình huống | Kết quả |
|---|---|
| Sale không tồn tại | `404` |
| Sale không active hoặc ngoài thời gian | `409` |
| Product inactive | `409` |
| Quantity vượt limit | `409` |
| Không đủ stock | `409` |
| Tổng tiền vượt DECIMAL limit | `400` |
| Key dùng với payload khác | `409` |
| Transaction pool wait/timeout | `503` |
| Duplicate key đã committed | Trả existing order |

## Dữ liệu thay đổi

Purchase thành công tạo:

- 1 `Order`;
- 1 `OrderItem`;
- 1 `InventoryReservation`;
- thay đổi `availableQuantity` và `reservedQuantity`.

Purchase thất bại không để lại ba record này.

## Mã nguồn liên quan

- `../../src/orders/controllers/orders.controller.ts`
- `../../src/orders/services/orders.service.ts`
- `../../src/orders/dto/purchase.dto.ts`
- `../../src/reservations/services/reservations.service.ts`
- `../../src/inventory/services/inventory.service.ts`
- `../../src/flash-sales/services/flash-sales.service.ts`
