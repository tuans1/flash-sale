# Chức năng hiện có và quy tắc nghiệp vụ

## Phạm vi API

| API | Quyền | Hành vi |
| --- | --- | --- |
| `GET /` | Công khai | `200`, chuỗi `Hello World!`; dùng để kiểm tra kết nối HTTP. |
| `POST /auth/register`, `POST /auth/login` | Công khai | Đăng ký `201`, đăng nhập `200`; trả về thông tin người dùng và access token. |
| `GET /users?email=…`, `GET /users/:id` | Bearer JWT | `200` và thông tin công khai của người dùng tìm được. Mọi tài khoản đã đăng nhập đều tra cứu được; không có phân quyền vai trò. |
| `GET /flash-sales`, `GET /flash-sales/:id` | Bearer JWT | `200`, đọc danh sách hoặc chi tiết chiến dịch, sản phẩm và tồn kho. Không lọc theo trạng thái chiến dịch, thời gian hay trạng thái sản phẩm. |
| `POST /flash-sales/:id/purchase` | Bearer JWT | `201`, tạo đơn giữ hàng hoặc trả lại đơn có cùng khóa idempotency. |
| `GET /orders`, `GET /orders/:id` | Bearer JWT | `200`, chỉ đọc đơn của người đang đăng nhập. ID của người khác trả `404` như ID không tồn tại. |
| `POST /orders/:id/confirm`, `POST /orders/:id/cancel` | Bearer JWT, chủ đơn | `200` với đơn sau khi xác nhận hoặc hủy; không cần body. Chủ đơn được xác định từ JWT, không phải từ tham số do client gửi. |

Định dạng body, query, header và kết quả cụ thể có trong [hướng dẫn API](./api-testing.md). JWT hết hạn sau 900 giây, không có refresh token; tài khoản được đọc lại từ PostgreSQL mỗi lần đi qua guard. API không trả trường `passwordHash`.

## Mua hàng và giao dịch

1. [OrdersService](../../src/orders/services/orders.service.ts) mở giao dịch PostgreSQL `READ COMMITTED`. Nếu có `Idempotency-Key`, lấy advisory lock theo người dùng và khóa trước. Cùng khóa, chiến dịch và số lượng trả lại đơn đã lưu (kể cả trạng thái cuối); cùng khóa nhưng khác chiến dịch hoặc số lượng trả `409`. Khóa phân biệt hoa thường, không có TTL; giao dịch thất bại không giữ khóa trên bảng đơn.
2. [FlashSalesService](../../src/flash-sales/services/flash-sales.service.ts) đọc PostgreSQL, không dùng cache. Chiến dịch và sản phẩm phải `ACTIVE`, với `startAt <= now < endAt`. Kiểm tra giới hạn mỗi đơn, tổng tiền và tồn khả dụng trước khi ghi. Giá sử dụng `salePrice`, không phải giá niêm yết của sản phẩm.
3. Tạo đơn `PENDING` và một dòng hàng có tên/giá tại thời điểm mua. [ReservationsService](../../src/reservations/services/reservations.service.ts) khóa theo người dùng và chiến dịch để kiểm tra tổng `quantity` của lượt giữ `ACTIVE` và `CONFIRMED`, rồi tạo lượt giữ `ACTIVE` với hạn 15 phút tính từ lúc lấy thời gian trong luồng mua.
4. [InventoryService](../../src/inventory/services/inventory.service.ts) chỉ chuyển từ khả dụng sang đang giữ nếu còn đủ số lượng. Kiểm tra lại cửa sổ mua sau khi cập nhật tồn kho vì giao dịch có thể đã chờ khóa đến sau `endAt`. Mọi thay đổi commit hoặc rollback cùng nhau. Kiểm tra tồn sớm có thể từ chối ngay trước khi một giao dịch khác trả hàng; kiểm tra có điều kiện ở lần cập nhật cuối mới bảo vệ chống bán vượt tồn.

Lượt giữ `ACTIVE` vẫn chiếm tồn kho và hạn mức dù đã quá giờ, cho đến khi hủy hoặc worker xử lý. `RELEASED` và `EXPIRED` không còn tính vào hạn mức. Giới hạn được tính riêng cho mỗi người dùng, mỗi chiến dịch.

## Vòng đời đơn và tồn kho

| Sự kiện | Trạng thái đơn/lượt giữ sau commit | Thay đổi tồn kho với số lượng `q` |
| --- | --- | --- |
| Mua thành công | `PENDING` / `ACTIVE` | Khả dụng `-q`, đang giữ `+q`. |
| Xác nhận trước hạn | `CONFIRMED` / `CONFIRMED` | Đang giữ `-q`, đã bán `+q`. |
| Hủy khi còn `PENDING` | `CANCELLED` / `RELEASED` | Đang giữ `-q`, khả dụng `+q`. |
| Worker xử lý lượt giữ tới hạn | `EXPIRED` / `EXPIRED` | Đang giữ `-q`, khả dụng `+q`. |

Xác nhận, hủy và hết hạn khóa cùng dòng đơn trước khi ghi, nên chỉ một chuyển trạng thái được thực hiện. Xác nhận kiểm tra `clock_timestamp()` của PostgreSQL sau khi cập nhật tồn trong giao dịch; nếu đã đến hạn thì rollback và trả `409`. Hủy vẫn có thể thành công sau hạn nếu đơn còn `PENDING`. Gọi lại cùng thao tác xác nhận/hủy trả `200` với đơn hiện tại, không đổi tồn lần nữa; chuyển sang trạng thái cuối khác trả `409`.

[Worker hết hạn](../../src/orders/services/expiration.worker.ts) chạy **trong mỗi tiến trình NestJS** có `RESERVATION_EXPIRY_ENABLED=true` (mặc định). Mỗi 5 giây, worker quét tối đa 100 lượt giữ `ACTIVE` đến hạn theo `(expires_at, id)`, dùng đồng hồ PostgreSQL và không chồng hai lượt quét trong cùng tiến trình. Lỗi từng bản ghi được log và thử lại sau khi con trỏ quay vòng; lỗi lượt quét được thử lại ở lần chạy sau. 5 giây là chu kỳ quét, không phải cam kết thời gian trả hàng. Không có queue, tiến trình worker riêng hay API ép hết hạn.

## Bảng và ràng buộc dữ liệu

Theo [schema Prisma](../../prisma/schema.prisma) và [migration đã commit](../../prisma/migrations):

| Bảng | Quan hệ và điểm cần kiểm tra |
| --- | --- |
| `users` | Email chuẩn hóa và duy nhất; lưu bcrypt hash, không lưu JWT vào bảng. Một người có nhiều đơn/lượt giữ và tối đa một giỏ. |
| `products`, `carts`, `cart_items` | Giá niêm yết không âm, sản phẩm mặc định `INACTIVE`. Mỗi sản phẩm xuất hiện tối đa một lần trong một giỏ; số lượng dương. Giỏ không tham gia mua flash sale, không có API giỏ hàng hay API danh mục sản phẩm riêng. |
| `flash_sales`, `flash_sale_inventories` | Mỗi chiến dịch tham chiếu một sản phẩm, có tối đa một dòng tồn kho. Giá bán và giới hạn dương, `start_at < end_at`. Tồn không âm và `total_quantity = available_quantity + reserved_quantity + sold_quantity`. |
| `orders`, `order_items` | Đơn thuộc một người và một chiến dịch. API mua tạo đúng một item; `subtotal = unit_price_snapshot * quantity`. Tiền lưu `DECIMAL(12,2)` và trả dưới dạng chuỗi hai chữ số thập phân. Cặp `(user_id, idempotency_key)` là duy nhất khi có khóa; `NULL` cho phép nhiều đơn không khóa. |
| `inventory_reservations` | Tối đa một dòng theo `order_id`, có số lượng dương và `expires_at > created_at`. Khóa ngoại ghép buộc dòng giữ và đơn có cùng người dùng/chiến dịch. Xóa order bằng SQL làm xóa dây chuyền item và lượt giữ nhưng **không** tự hoàn tồn kho; không có API xóa đơn. |

## Redis và khác biệt với tài liệu cũ

- Redis bắt buộc khi khởi động; nếu mất kết nối sau đó, rate limit bỏ qua khi lệnh Redis lỗi, còn lượt đọc chiến dịch lấy dữ liệu từ PostgreSQL khi không dùng được cache. Redis không lưu tồn kho chính thức hay khóa idempotency.
- Rate limit dùng cửa sổ cố định và khóa chặn riêng, cập nhật nguyên tử. Mặc định: `default` 100 lượt/60 giây cho mỗi user đã xác thực hoặc IP trên route công khai; `auth` 10 lượt/60 giây theo IP, dùng chung cho đăng nhập và đăng ký; `purchase` 5 lượt/10 giây theo user, dùng chung trên mọi chiến dịch. Các instance cùng prefix dùng chung bộ đếm. Không cấu hình `trust proxy`, nên sau proxy các request công khai có thể dùng chung IP proxy.
- Cache danh sách theo `page:pageSize`, chi tiết theo ID, TTL mặc định 2.000 ms. `0` tắt cache. Không cache `404`, không xóa cache ngay khi mua, hủy, xác nhận hay hết hạn. Cache có thể hiển thị tồn cũ tới khi TTL hết.
- [Architecture](../architecture.md) gọi hai API đọc chiến dịch là *public reads*, nhưng [controller](../../src/flash-sales/controllers/flash-sales.controller.ts) không có `@Public()` và [e2e](../../test/orders.e2e-spec.ts) xác nhận thiếu JWT trả `401`. [ERD](../erd.md) ghi phạm vi Phase 3; mô tả Phase 5 ở đây lấy từ worker và luồng cập nhật đơn hiện tại. Thứ tự ghi của giao dịch mua cũng khác thứ tự khái niệm trong [PRD](../prd.md): item và lượt giữ được ghi trước bước cập nhật tồn có điều kiện, nhưng chỉ có hiệu lực khi cả giao dịch commit.
- Không có API quản trị chiến dịch/tồn kho, tự chuyển trạng thái chiến dịch theo giờ, giỏ hàng, thanh toán thật hay RBAC. Xác nhận đơn là mô phỏng hoàn tất đơn.
