# Hết hạn reservation

## Feature giải quyết vấn đề gì?

Purchase tạo reservation ACTIVE trong 15 phút. Nếu user không confirm trong thời gian đó, reservation phải:

- chuyển sang `EXPIRED`;
- release quantity về available stock;
- chuyển order thành `EXPIRED`;
- cho phép user mua lại campaign.

Project không dùng queue hoặc event bus cho task này. Feature được implement bằng scheduled in-process worker và PostgreSQL transaction.

## Entry points

Feature không có public endpoint trực tiếp.

Worker chạy tự động mỗi 5 giây khi:

- `RESERVATION_EXPIRY_ENABLED=true`;
- không có scan đang chạy;
- module chưa shutdown.

Mã nguồn:

- `../../src/orders/services/expiration.worker.ts`
- `../../src/orders/services/orders.service.ts`
- `../../src/reservations/services/reservations.service.ts`
- `../../src/inventory/services/inventory.service.ts`

## TTL

Khi purchase tạo reservation:

```text
expiresAt = transactionNow + 15 phút
```

TTL nằm ở data của reservation, không nằm trong Redis TTL và không phụ thuộc restart của worker.

## Scheduled scan

Mỗi instance enabled chạy interval độc lập:

1. Đọc database clock bằng `clock_timestamp()`.
2. Tìm tối đa 100 reservation:
   - `status = ACTIVE`;
   - `expiresAt <= databaseNow`.
3. Sắp xếp theo `expiresAt ASC`, sau đó `id ASC`.
4. Với từng reservation, gọi `OrdersService.expire(orderId)`.
5. Cursor lưu reservation vừa xử lý.
6. Nếu scan không tìm thêm record, reset cursor.

Cursor chỉ là memory optimization. PostgreSQL query mới vẫn là source of truth. Restart app thì quay lại scan từ đầu.

```mermaid
flowchart TD
  Timer[Interval every 5 seconds] --> Enabled{Enabled + not running?}
  Enabled -->|No| Skip[Skip]
  Enabled -->|Yes| Clock[Get PostgreSQL clock]
  Clock --> Query[Find up to 100 expired ACTIVE reservations]
  Query --> Empty{No rows?}
  Empty -->|Yes| Reset[Reset cursor]
  Empty -->|No| Each[Process each reservation]
  Each --> Lock[OrdersService.expire locks order]
  Lock --> Result{Expired and committed?}
  Result -->|Yes| Next[Advance cursor]
  Result -->|No or error| Log[Log failure / skip]
  Log --> Next
  Next --> Finished[Wait next 5 seconds]
```

## Expire transaction

`OrdersService.expire()` làm toàn bộ nghiệp vụ trong một transaction:

1. Lock order row `FOR UPDATE`.
2. Nếu order không tồn tại, trả `false`.
3. Nếu order không còn PENDING, trả `false`.
4. Kiểm tra reservation ACTIVE.
5. Đọc database clock.
6. Nếu `expiresAt > clock.now`, trả `false`.
7. Chuyển reservation ACTIVE -> EXPIRED.
8. Release inventory:

```text
reservedQuantity -= quantity
availableQuantity += quantity
```

9. Order PENDING -> EXPIRED.
10. Commit và trả `true`.

Chỉ một transaction thành công vì order row lock và reservation UPDATE điều kiện `status = ACTIVE`.

## Concurrent workers

Hai instance có thể scan cùng một reservation:

- worker thứ nhất lock order và expire;
- worker thứ hai chờ rồi đọc order đã `EXPIRED`;
- worker thứ hai trả `false`.

Nên chỉ một lần inventory release thành công.

Worker không dùng distributed job lock. PostgreSQL order row lock và trạng thái PENDING/ACTIVE là cơ chế chống double processing.

## Cursor behavior

Cursor được lưu theo `(expiresAt, id)`:

- sau batch, lần quét tiếp theo bỏ qua item có:
  - `expiresAt` nhỏ hơn cursor;
  - cùng `expiresAt` nhưng `id <= cursor.id`.
- khi batch scan gặp lỗi item riêng, worker vẫn tiến cursor và log lỗi;
- lần batch sau khi wrap reset cursor sẽ trả lại item lỗi để retry.

Cursor không được chia sẻ giữa app instances. Mỗi instance có thể quét trùng nhau, nhưng transaction idempotency bảo vệ state.

## Failure behavior

Không có retry count, backoff hoặc dead-letter queue:

- DB scan lỗi: interval tiếp theo thử lại.
- Một reservation expire lỗi: worker log lỗi, tiếp tục item khác và cursor wrap khiến item lỗi có cơ hội retry.
- Transaction lỗi: rollback inventory/reservation/order cùng lúc.
- Worker không overlap scan: interval thấy `running` và bỏ qua.
- Khi shutdown: worker set `stopping=true` và đợi scan đang chạy kết thúc.

Đây là at-least-best-effort polling, không phải queue guarantee.

## Interaction với cancel/confirm

Hai thao tác có thể xảy ra cùng thời điểm:

| Winner | End state |
|---|---|
| Confirm lấy lock trước và chưa hết hạn | CONFIRMED + SOLD |
| Cancel lấy lock trước | CANCELLED + AVAILABLE |
| Expire lấy lock trước | EXPIRED + AVAILABLE |
| Cancel sau deadline nhưng trước expire | Có thể CANCELLED + AVAILABLE |

Kết quả cuối phụ thuộc transaction lấy row lock trước. Sau khi có terminal state, thao tác khác không được thay đổi nó.

## Product limit sau expiry

Khi reservation ACTIVE hết hạn:

- reservation không còn ACTIVE;
- aggregate purchase limit của user không tính nó;
- inventory available tăng;
- user có thể tạo purchase mới.

## Hạn chế production

- Không có worker metrics;
- Không có distributed queue ack;
- Không có DLQ;
- Một backlog 100 reservation/batch có thể lag;
- Restart không mất reservation TTL nhưng worker cần quét lại;
- Database outage làm toàn bộ scan thất bại rồi retry ở interval tiếp theo.

## Mã nguồn liên quan

- `../../src/orders/services/expiration.worker.ts`
- `../../src/orders/services/orders.service.ts`
- `../../src/reservations/services/reservations.service.ts`
- `../../src/inventory/services/inventory.service.ts`
