# Kiểm thử API và đối chiếu PostgreSQL

Các ví dụ dùng PowerShell và backend local đã [migrate và seed](./seed-and-reset.md). Dùng `curl.exe -i` để xem mã HTTP và header; `Invoke-RestMethod` để lấy dữ liệu JSON vào biến. Với request có JSON, gửi `Content-Type: application/json`.

## Kiểm tra kết nối

```powershell
$api = 'http://localhost:3000'
curl.exe -i "$api/"
```

`200`, body văn bản `Hello World!`; không cần JWT và không tạo dữ liệu.

## Đăng ký, đăng nhập và tra cứu người dùng

`POST /auth/register` và `POST /auth/login` không cần JWT. Cả hai nhận đúng hai trường JSON: `email`, `password`. Email được trim, chuyển chữ thường, phải hợp lệ và không quá 255 ký tự. Đăng ký yêu cầu mật khẩu ít nhất 8 ký tự, tối đa 72 byte UTF-8, không chứa NUL. Đăng nhập nhận mật khẩu dài 1–1.024 ký tự ở DTO; mật khẩu không tương thích bcrypt (ví dụ trên 72 byte) không xác thực được. Không gửi trường thừa như `role`.

```powershell
$newEmail = "qa-register-$([guid]::NewGuid().ToString('N'))@example.test"
$newPassword = Read-Host 'Nhap mat khau local cho tai khoan dang ky'
$registration = @{ email = $newEmail; password = $newPassword } | ConvertTo-Json -Compress
$registered = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$api/auth/register" `
  -ContentType 'application/json' -Body ([System.Text.Encoding]::UTF8.GetBytes($registration))
$registered.StatusCode
$newUser = $registered.Content | ConvertFrom-Json

$seedPassword = Read-Host 'Nhap gia tri SEED_PASSWORD tu du lieu seed'
function Login-SeedUser($email) {
  Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' `
    -Body (@{ email = $email; password = $seedPassword } | ConvertTo-Json -Compress)
}
$alice = Login-SeedUser 'alice@flash-sale.test'
$aliceHeaders = @{ Authorization = "Bearer $($alice.accessToken)" }
```

Đăng ký trả `201`, đăng nhập trả `200`, cùng cấu trúc (ID, thời gian và token chỉ minh họa):

```json
{
  "accessToken": "<JWT>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": {
    "id": "10000000-0000-4000-8000-000000000001",
    "email": "alice@flash-sale.test",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

Tra cứu bằng `GET /users/:id` (UUID) hoặc `GET /users?email=…` (bắt buộc, URL-encode nếu cần). Cả hai yêu cầu JWT, trả `200` với chính cấu trúc `user` ở trên, không bọc trong `user` và không có hash.

```powershell
curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" "$api/users/$($alice.user.id)"
curl.exe -i -G -H "Authorization: Bearer $($alice.accessToken)" --data-urlencode 'email= BOB@flash-sale.test ' "$api/users"
```

Đối chiếu trong `psql`: thay email bên dưới bằng email vừa đăng ký, kết quả có đúng một dòng chữ thường và `bcrypt_format = true`. Việc đăng nhập/tra cứu không tạo đơn hay thay đổi tồn kho.

```sql
\set email '<email vừa đăng ký>'
SELECT id, email, password_hash LIKE '$2b$%' AS bcrypt_format
FROM users WHERE email = lower(btrim(:'email'));
```

## Đọc chiến dịch

```powershell
$sale = '30000000-0000-4000-8000-000000000001'
curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" "$api/flash-sales?page=1&pageSize=2"
curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" "$api/flash-sales/$sale"
```

- `GET /flash-sales` trả `200` với `{ items, total, page, pageSize }`; sắp theo `startAt DESC, id DESC`. `GET /orders` dùng cùng dạng phân trang, nhưng sắp theo `createdAt DESC, id DESC`. `page` mặc định 1, tối đa 1.000.000; `pageSize` mặc định 20, tối đa 100. Giá trị phải là số nguyên dương, query có trường lạ trả `400`.
- `GET /flash-sales/:id` trả `200` với `{ id, name, salePrice, startAt, endAt, status, maxQuantityPerUser, product, inventory }`; `product` có `{ id, name, description, status }`, `description` có thể `null`. `inventory` có `{ totalQuantity, availableQuantity, reservedQuantity, soldQuantity }` hoặc `null` nếu không có dòng tồn kho. Phần tử trong danh sách có cùng cấu trúc. Trên seed sạch, chi tiết `01` có `salePrice: "199.99"` và tồn `100/100/0/0`.
- ID không phải UUID trả `400`; UUID hợp lệ không tồn tại trả `404`. Kết quả có thể lệch với PostgreSQL trong TTL; kiểm tra [truy vấn tồn kho](#đối-chiếu-postgresql) và đọc lại sau TTL.

## Mua, đọc đơn, xác nhận và hủy

`POST /flash-sales/:id/purchase` yêu cầu UUID chiến dịch và JWT. Body là `{ "quantity": 1 }`; `quantity` là số nguyên JSON từ 1 đến 2.147.483.647, không nhận chuỗi `"1"` hoặc trường `userId`, giá hay tổng tiền do client gửi. Header `Idempotency-Key` tùy chọn, hợp lệ nếu dài 1–128 ký tự ASCII trong tập `[A-Za-z0-9._:-]`. Tạo khóa mới cho mỗi ý định mua, giữ nguyên khóa khi retry.

Để thử khóa rỗng bằng cURL, dùng `-H 'Idempotency-Key;'`: cú pháp này gửi header có giá trị rỗng thay vì bỏ header.

```powershell
$key = [guid]::NewGuid().ToString()
$purchaseHeaders = $aliceHeaders.Clone()
$purchaseHeaders['Idempotency-Key'] = $key
$order = Invoke-RestMethod -Method Post -Uri "$api/flash-sales/$sale/purchase" `
  -Headers $purchaseHeaders -ContentType 'application/json' -Body '{"quantity":1}'

# Cung chien dich, so luong va key: xem HTTP 201 va kiem tra ID giong $order.id.
'{"quantity":1}' | curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" `
  -H "Idempotency-Key: $key" -H 'Content-Type: application/json' --data-binary '@-' `
  "$api/flash-sales/$sale/purchase"
```

Mua mới trả `201` có cấu trúc như sau (ID phát sinh và thời gian minh họa). Retry hợp lệ cũng trả `201` với ID cũ và trạng thái **hiện tại**.

```json
{
  "id": "40000000-0000-4000-8000-000000000001",
  "flashSaleId": "30000000-0000-4000-8000-000000000001",
  "status": "PENDING",
  "totalAmount": "199.99",
  "createdAt": "2026-12-01T10:00:00.000Z",
  "updatedAt": "2026-12-01T10:00:00.000Z",
  "items": [
    {
      "id": "40000000-0000-4000-8000-000000000002",
      "productId": "20000000-0000-4000-8000-000000000001",
      "productNameSnapshot": "Sony WH-1000XM5 Wireless Noise Cancelling Headphones",
      "unitPriceSnapshot": "199.99",
      "quantity": 1,
      "subtotal": "199.99"
    }
  ],
  "reservation": {
    "id": "40000000-0000-4000-8000-000000000003",
    "quantity": 1,
    "status": "ACTIVE",
    "expiresAt": "2026-12-01T10:15:00.000Z"
  }
}
```

Đọc đơn trả `200`: `GET /orders` chứa các đơn của người dùng trong `items`, `GET /orders/:id` trả trực tiếp một đơn. Xác nhận/hủy không cần body và trả `200` với cùng cấu trúc đơn nhưng thay trạng thái; chỉ chọn một thao tác cho mỗi đơn `PENDING`.

```powershell
curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" "$api/orders?page=1&pageSize=5"
curl.exe -i -H "Authorization: Bearer $($alice.accessToken)" "$api/orders/$($order.id)"
curl.exe -i -X POST -H "Authorization: Bearer $($alice.accessToken)" "$api/orders/$($order.id)/confirm"
# De thu huy thanh cong, mua don PENDING moi va gan lai $order truoc khi chay:
# curl.exe -i -X POST -H "Authorization: Bearer $($alice.accessToken)" "$api/orders/$($order.id)/cancel"
```

Để thử quyền sở hữu, đăng nhập Bob bằng `Login-SeedUser`, thay header bằng token của Bob rồi đọc, xác nhận hoặc hủy đơn của Alice: cả ba trả `404`. `GET /orders` với Bob không được chứa đơn đó. Kiểm tra các thay đổi tồn kho theo [bảng vòng đời](./feature-overview.md#vòng-đời-đơn-và-tồn-kho).

## Đọc lỗi HTTP

| HTTP | Kỳ vọng cần phân biệt |
| --- | --- |
| `400` | Sai DTO/UUID/phân trang/khóa; lỗi schema có `message` dạng mảng. Tổng tiền vượt `9999999999.99` trả `Order total exceeds supported amount`. |
| `401` | Route cần JWT nhưng thiếu/sai/hết hạn; đăng nhập sai trả `Invalid email or password` dù sai mật khẩu hay email không tồn tại. |
| `404` | `User not found`, `Flash sale not found` hoặc `Order not found` (gồm đơn của người khác). |
| `409` | `Email is already registered`, `Flash sale is not active`, `Product is not active`, `Insufficient flash sale inventory`, `Flash sale purchase limit exceeded`, `Idempotency-Key was already used for a different purchase`, `Reservation has expired` hoặc `Order cannot transition to requested status`, tùy thao tác. |
| `429` | `{"statusCode":429,"message":"Too many requests, please retry later"}`. Xem `Retry-After`, `Retry-After-auth` hoặc `Retry-After-purchase` (giây). Request bị chặn không tới giao dịch mua. |
| `503` | Khi giao dịch mua gặp Prisma `P2028`: `Purchase could not be processed in time, please retry`. Đối chiếu log và DB; retry với cùng khóa, không tự động retry request không khóa. |

## Đối chiếu PostgreSQL

Trong [phiên `psql` test](./seed-and-reset.md#2-migration-seed-và-khởi-động), đặt `campaign` và `order_id` (ID trả về từ API) rồi chạy:

```sql
\set campaign '30000000-0000-4000-8000-000000000001'
\set order_id '<order.id từ API>'

-- Tồn kho thực và số lượng tính lại từ lượt giữ.
SELECT i.total_quantity, i.available_quantity, i.reserved_quantity, i.sold_quantity,
       i.total_quantity = i.available_quantity + i.reserved_quantity + i.sold_quantity AS balanced,
       COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'ACTIVE'), 0) AS quantity_active,
       COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'CONFIRMED'), 0) AS quantity_confirmed
FROM flash_sale_inventories i
LEFT JOIN inventory_reservations r ON r.flash_sale_id = i.flash_sale_id
WHERE i.flash_sale_id = :'campaign'::uuid
GROUP BY i.id;

-- Trạng thái đơn/lượt giữ và snapshot tại thời điểm mua.
SELECT o.id, o.user_id, o.idempotency_key, o.status AS order_status, o.total_amount,
       oi.product_id, oi.product_name_snapshot, oi.unit_price_snapshot, oi.quantity, oi.subtotal,
       r.id AS reservation_id, r.status AS reservation_status,
       r.quantity AS reservation_quantity, r.expires_at
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
LEFT JOIN inventory_reservations r ON r.order_id = o.id
WHERE o.id = :'order_id'::uuid;
```

`balanced` phải `true`, các bộ đếm không âm, `reserved_quantity = quantity_active` và `sold_quantity = quantity_confirmed`. Mua thành công tạo một đơn, một item và một lượt giữ. Với ca thất bại, so sánh tồn kho, số đơn/item/lượt giữ hoặc lọc theo `user_id` và khóa trước/sau; không được có hàng ghi dở. [Hướng dẫn đồng thời](./concurrency-testing.md#đối-chiếu-sau-bài-tải) có thêm truy vấn tổng hợp theo chiến dịch.
