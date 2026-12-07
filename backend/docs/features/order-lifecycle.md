# Order lifecycle

## Feature giải quyết vấn đề gì?

Sau purchase, một order PENDING có ba outcome:

- `CONFIRMED`: reservation được chuyển thành sold;
- `CANCELLED`: reservation được release;
- `EXPIRED`: reservation hết hạn và stock được release.

Feature này phải bảo đảm:

- chỉ owner được xem hoặc confirm/cancel order;
- cùng một terminal state được xử lý an toàn khi request lặp lại;
- confirm/cancel/expire không race nhau;
- inventory counters tương ứng state.

## Entry points

- `GET /orders?page=1&pageSize=20`
- `GET /orders/:id`
- `POST /orders/:id/confirm`
- `POST /orders/:id/cancel`

Mã nguồn:

- Controller: `../../src/orders/controllers/orders.controller.ts`
- Service: `../../src/orders/services/orders.service.ts`
- Reservation service: `../../src/reservations/services/reservations.service.ts`
- Inventory service: `../../src/inventory/services/inventory.service.ts`
- Response mapping: `../../src/orders/dto/order-response.dto.ts`

## State model

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED: Confirm before expiresAt
  PENDING --> CANCELLED: Owner cancels
  PENDING --> EXPIRED: Scheduled expiry
  CONFIRMED --> [*]
  CANCELLED --> [*]
  EXPIRED --> [*]
```

Mỗi order PENDING có một reservation ACTIVE. Không có direct transition từ CONFIRMED/CANCELLED/EXPIRED sang state khác.

## List và detail

`GET /orders`:

- luôn filter `userId = currentUser.id`;
- sort `createdAt DESC`, sau đó `id DESC`;
- trả tổng, page, pageSize.

`GET /orders/:id`:

- query `id + userId`;
- order thuộc user khác trả `404`, không leak sự tồn tại.

Purchase response và order detail dùng cùng `orderResponseSelect`, nên total và snapshot luôn serialize nhất quán.

## Confirm

### Happy path

1. Tìm order theo `(id, current user)`.
2. Transaction lấy `FOR UPDATE` trên order row.
3. Nếu order đã `CONFIRMED`, trả state hiện tại.
4. Nếu status khác PENDING, trả `409`.
5. Kiểm tra reservation ACTIVE.
6. Lấy database clock bằng `clock_timestamp()`.
7. Nếu database clock `>= expiresAt`, trả `409`.
8. Transaction chuyển reservation ACTIVE -> CONFIRMED.
9. Inventory chuyển quantity:

```text
reservedQuantity -= quantity
soldQuantity += quantity
```

10. Order chuyển PENDING -> CONFIRMED.

```mermaid
sequenceDiagram
  participant C as Owner
  participant API as Orders API
  participant TX as PostgreSQL
  participant R as Reservation
  participant I as Inventory
  C->>API: POST /orders/:id/confirm
  API->>TX: Begin + FOR UPDATE order
  TX->>TX: Check owner + PENDING
  TX->>TX: Check ACTIVE reservation
  TX->>TX: Read clock_timestamp
  alt Before expiresAt
    TX->>R: ACTIVE -> CONFIRMED
    TX->>I: reserved -= q, sold += q
    TX->>TX: PENDING -> CONFIRMED
    TX-->>C: 200 CONFIRMED
  else Deadline passed
    TX-->>C: 409 Reservation has expired
  end
```

Confirm dùng database clock thay vì Node.js `Date` để deadline không phụ thuộc clock của từng app instance.

Nếu client gọi confirm nhiều lần, các request sau lock order rồi thấy status đã target và trả success với state hiện tại.

## Cancel

### Happy path

1. Lock order theo `(id, current user)`.
2. Repeat cancel PENDING? Nếu status đã `CANCELLED`, trả state hiện tại.
3. Chỉ PENDING mới được cancel.
4. Kiểm tra reservation ACTIVE.
5. Chuyển reservation ACTIVE -> RELEASED.
6. Inventory:

```text
reservedQuantity -= quantity
availableQuantity += quantity
```

7. Order PENDING -> CANCELLED.

Cancel có thể thành công sau `expiresAt` nếu scheduled expiration chưa chạy. Code không check deadline ở cancel; cancellation thắng theo thứ tự transaction lấy order lock.

Khi cancel xong, reservation không còn tính trong purchase limit nên user có thể mua lại.

## Race confirm/cancel

Hai request confirm và cancel cùng order cùng tranh lock `FOR UPDATE`.

- Request lấy lock đầu tiên:
  - confirm có thể chuyển `CONFIRMED`;
  - cancel có thể chuyển `CANCELLED`.
- Request thứ hai sau đó đọc PENDING? Không còn PENDING nữa.
- Nó nhận `409 Order cannot transition to requested status`.

Giá trị database được commit trước khi request thứ hai kiểm tra, nên race không tạo hai terminal state hoặc inventory update trùng.

## Duplicate transitions

Confirm hoặc cancel target giống state hiện tại được xem là success:

- `CONFIRMED` gọi confirm tiếp -> trả order CONFIRMED;
- `CANCELLED` gọi cancel tiếp -> trả order CANCELLED.

Nhưng:

- cancel một order CONFIRMED -> `409`;
- confirm một order CANCELLED -> `409`;
- confirm sau expiry -> `409`.

## Failure matrix

| Tình huống | Kết quả |
|---|---|
| Không JWT | `401` |
| Order ID sai | `404` |
| Order thuộc user khác | `404` |
| Confirm khi không còn PENDING | `409` |
| Reservation không ACTIVE | Service throws internal error nếu invariant bị vi phạm |
| Confirm sau deadline | `409` |
| Confirm và cancel race | Một request `200`, một `409` |
| Cancel sau expiry nhưng chưa expired | Có thể `200 CANCELLED` |

## Dữ liệu inventory

| Transition | available | reserved | sold |
|---|---:|---:|---:|
| Purchase reserve | giảm | tăng | giữ |
| Confirm | giữ | giảm | tăng |
| Cancel | tăng | giảm | giữ |
| Expire | tăng | giảm | giữ |

Database CHECK constraint bảo vệ tổng:

```text
total = available + reserved + sold
```

## Mã nguồn liên quan

- `../../src/orders/controllers/orders.controller.ts`
- `../../src/orders/services/orders.service.ts`
- `../../src/reservations/services/reservations.service.ts`
- `../../src/inventory/services/inventory.service.ts`
- `../../src/orders/dto/order-response.dto.ts`
