# Chuẩn bị và làm sạch môi trường test

Chạy các lệnh PowerShell dưới đây từ thư mục `backend`. Dùng Node.js 24, pnpm và Docker chạy Linux containers. Chỉ dùng một PostgreSQL database và Redis/prefix dành riêng cho local/test. Nếu các cổng 5432, 6379 hoặc 3000 đã có tiến trình khác dùng, xác minh dịch vụ và cấu hình đích; không dừng dịch vụ dùng chung.

## 1. PostgreSQL, Redis và biến môi trường

```powershell
pnpm install
docker compose -f .docker\docker-compose.yml up -d --wait postgres redis
docker compose -f .docker\docker-compose.yml exec -T postgres createdb -U postgres flash_sale_test
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Compose có PostgreSQL 17 (cổng host 5432, volume lưu dữ liệu) và Redis 7.4 (chỉ bind `127.0.0.1:6379` ở host). Nếu `flash_sale_test` đã tồn tại, chỉ dùng lại khi chắc chắn đó là DB test dành riêng cho bạn; nếu không, tạo DB bằng tên riêng khác. Nếu PostgreSQL đã có sẵn, chỉ cần `pnpm run tools:redis:up` để chạy Redis của repo. Schema yêu cầu PostgreSQL 13 trở lên.

Dựa theo [`.env.example`](../../.env.example), đặt `DATABASE_URL` trỏ đến DB test mới (ví dụ đổi `/flash_sale?schema=public` thành `/flash_sale_test?schema=public`), `REDIS_URL=redis://127.0.0.1:6379` nếu dùng Compose trên, và `JWT_SECRET` bằng giá trị vừa tạo (tối thiểu 32 byte). Đặt `REDIS_KEY_PREFIX` riêng, ví dụ `flash-sale-qa-local:`, không trùng các tiến trình khác trên cùng Redis. Không commit `.env` hoặc bí mật. Nếu dùng `.env.test` cho e2e, kiểm tra URL test trong đó riêng; biến môi trường đã đặt trong terminal cũng có thể ghi đè giá trị từ file.

## 2. Migration, seed và khởi động

```powershell
# Chỉ in host, cổng, tên DB và schema; không in URL chứa thông tin đăng nhập.
node --env-file=.env -e "const u = new URL(process.env.DATABASE_URL); console.log(u.hostname, u.port, u.pathname, u.searchParams.get('schema') ?? 'public')"
```

Chỉ tiếp tục nếu kết quả trỏ đúng DB test vừa chuẩn bị:

```powershell
pnpm run db:deploy
pnpm run db:seed
pnpm run tools:redis:check
pnpm run start:dev
```

- `db:deploy` áp dụng các migration đã commit. `db:migrate` (`prisma migrate dev`) dành cho lúc phát triển schema, không cần cho lần kiểm thử này. Không dùng `db push`: các ràng buộc `CHECK` nằm trong SQL migration. Prisma 7 không tự seed sau khi migrate. Client được sinh ở `postinstall`; nếu thiếu, chạy `pnpm run db:generate`.
- `tools:redis:check` kiểm tra ghi/đọc và TTL bằng một khóa ngắn hạn, không xóa các khóa khác. Backend kiểm tra kết nối PostgreSQL và Redis lúc khởi động. Dùng terminal khác chạy `curl.exe -i http://localhost:3000/`, kỳ vọng `200` và `Hello World!` (đổi cổng nếu cần).
- Worker hết hạn tự chạy trong Nest, mặc định bật. Để thử đúng ca cần giữ đơn quá hạn ở `PENDING`, đặt `$env:RESERVATION_EXPIRY_ENABLED = 'false'` **trước khi khởi động** tiến trình test và bảo đảm không có instance khác đang quét cùng DB. Khởi động lại với `true` để quét tự động; không có lệnh worker riêng.
- Mở `psql` trong container PostgreSQL của Compose để đối chiếu (thay tên DB theo cấu hình của bạn):

```powershell
docker compose -f .docker\docker-compose.yml exec postgres psql -U postgres -d flash_sale_test
```

```sql
SELECT current_database(), current_schema(), clock_timestamp();
```

## 3. Chọn lệnh reset phù hợp

**Chỉ reset DB dùng một lần ở local/test.** Trước mỗi lệnh xóa: kiểm tra host, DB và schema như ở bước 2; dừng các tiến trình test/worker và k6 đang ghi vào DB đó. Script kiểm tra `NODE_ENV` không phải `production` và host là `localhost`, `127.0.0.1` hoặc `[::1]`. Kiểm tra host không chứng minh dữ liệu an toàn để xóa (ví dụ có thể đang dùng port forward). `SEED_ALLOW_REMOTE_DATABASE=true` chỉ dành cho DB test đã xác minh nhưng có hostname khác, không dùng để bỏ qua cảnh báo trên DB dùng chung hay production.

| Lệnh | Tác động |
| --- | --- |
| `pnpm run db:seed` | Đồng bộ sản phẩm/người dùng/giỏ mẫu, tạo chiến dịch kèm tồn kho nếu chiến dịch chưa tồn tại. Giữ các hàng không thuộc seed; không phục hồi tồn kho hay cài đặt chiến dịch cũ, không xóa đơn/lượt giữ. |
| `pnpm run db:reset` | `TRUNCATE ... RESTART IDENTITY CASCADE` các bảng trong schema hiện tại trừ `_prisma_migrations`. Giữ schema và lịch sử migration, không tự seed lại. |
| `pnpm run db:reseed` | Reset toàn bộ như trên rồi seed lại. Chọn khi cần trở về fixture ban đầu, không có đơn/lượt giữ. |
| `pnpm run loadtest:reset` | Xóa đơn của chiến dịch `30000000-0000-4000-8000-000000000001` (xóa dây chuyền item/lượt giữ) và trả tồn về `100/100/0/0` (tổng/khả dụng/đang giữ/đã bán). Không sửa tên, giá, trạng thái hoặc thời gian của chiến dịch; không tác động các chiến dịch khác. Cần seed trước nếu chưa có chiến dịch và tồn kho. |

Sau reset, lấy JWT mới và ghi nhận lại baseline bằng PostgreSQL. Teardown của k6 không reset DB. Redis không được dọn cùng các lệnh DB trên.

## 4. Cache và bộ đếm Redis giữa hai lần chạy

Ưu tiên đợi TTL hoặc đổi `REDIS_KEY_PREFIX` sang giá trị mới và khởi động lại backend test. Trong Compose local, có thể xem khóa theo **đúng prefix do bạn sở hữu** (`flash-sale-qa-local:` ở ví dụ):

```powershell
docker compose -f .docker\docker-compose.yml exec -T redis redis-cli --scan --pattern 'flash-sale-qa-local:cache*'
docker compose -f .docker\docker-compose.yml exec -T redis redis-cli --scan --pattern 'flash-sale-qa-local:throttle:*'
```

Mỗi bộ đếm có hậu tố `:hits` và có thêm `:block` khi bị chặn. Dùng `redis-cli PTTL '<tên-khóa-từ-SCAN>'` (ms; `-2` nghĩa là không tồn tại). Không có script thanh lọc riêng theo ca. Nếu thật sự cần xóa, dừng backend test rồi dùng `redis-cli UNLINK '<tên-khóa-chính-xác>'` qua `docker compose -f .docker\docker-compose.yml exec -T redis` cho từng khóa do lần chạy đó tạo; nếu reset một bộ đếm, kiểm tra cả hai hậu tố. Không dùng `FLUSHDB`, `FLUSHALL` hoặc xóa theo prefix dùng chung. Nếu `REDIS_URL` không trỏ tới Redis Compose mặc định, dùng đúng instance và logical DB của lần thử thay vì chạy lệnh Compose một cách máy móc.

## Chuẩn bị lượt giữ quá hạn (tùy chọn)

Cách kiểm tra đầy đủ là mua và chờ qua `reservation.expiresAt`. Để rút ngắn trên **DB test riêng**, mở `psql`, thay ID từ đơn vừa mua và đặt hạn mới cách khoảng 10 giây. Không chỉnh trạng thái hay bộ đếm tồn bằng tay:

```sql
\set order_id '<ID đơn PENDING của ca test>'
UPDATE inventory_reservations
SET expires_at = clock_timestamp() + interval '10 seconds',
    updated_at = clock_timestamp()
WHERE order_id = :'order_id'::uuid
  AND status = 'ACTIVE'
  AND created_at < clock_timestamp()
RETURNING order_id, status, expires_at;
```

Kỳ vọng đúng một hàng trả về; nếu không, dừng ca và xác minh lại ID/trạng thái. Cột `expires_at` phải lớn hơn `created_at`. Giữ worker bật để kiểm tra tự động, hoặc tắt worker **trước** ca để kiểm tra xác nhận trễ khi đơn vẫn `PENDING`. Dùng [truy vấn đối chiếu](./api-testing.md#đối-chiếu-postgresql) thay vì suy luận từ thời gian chờ.
