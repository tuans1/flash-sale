# Kiểm thử đồng thời và tải

Chỉ chạy trên backend local và DB/prefix Redis dành riêng cho lần thử. Mục tiêu **tính đúng** là không bán vượt tồn, không vượt hạn mức, không trùng đơn và không trả hàng hai lần. Đo **hiệu năng** là bước riêng: ghi latency, throughput và lỗi kỹ thuật trên cấu hình đã biết. `409` chỉ là kết quả nghiệp vụ hợp lệ nếu nguyên nhân đúng; nó không thay cho việc kiểm tra DB.

## Tranh chấp nhỏ: dùng e2e hiện có

Sau khi [chuẩn bị PostgreSQL và Redis](./seed-and-reset.md), chạy từ `backend`:

```powershell
pnpm exec vitest run --config vitest.config.e2e.ts orders.e2e-spec.ts performance.e2e-spec.ts
```

Fixture do test tự tạo, không đụng chiến dịch seed. Với ca chạy tay, có thể gửi các lệnh `curl.exe` trong [hướng dẫn API](./api-testing.md) từ hai terminal gần như cùng lúc, dùng cùng JWT và khóa khi kịch bản yêu cầu. Chạy tay ít request để nhìn rõ trạng thái; dùng e2e cho các ca cần số lượng và số lần tranh chấp cố định.

| Ca | Thiết lập và cách chạy | Bất biến cần kiểm tra |
| --- | --- | --- |
| Cùng khóa, cùng payload | E2E `deduplicates simultaneous retries`: tồn và hạn mức 1, gửi 20 lần mua cùng user/chiến dịch/`quantity: 1`/khóa qua hai app. | Cả 20 trả `201`, cùng ID; đúng một đơn/item/lượt giữ, tồn khả dụng/đang giữ/đã bán `0/1/0`. |
| Cùng khóa, payload xung đột | E2E `serializes conflicting concurrent uses`: cùng user/khóa, hai chiến dịch đủ tồn. Có thể thử tay cùng chiến dịch đủ tồn, gửi `quantity: 1` và `quantity: 2` với cùng khóa. | Một `201`, một `409` do xung đột khóa. Kết quả không quy định request nào thắng; chỉ payload đã commit trừ tồn. |
| Cùng user, khác khóa | E2E `enforces the cumulative user limit under concurrent requests`: tồn 30, hạn mức 5, 20 request mỗi request 2 đơn vị và khóa riêng. | Hai `201`, 18 `409 Flash sale purchase limit exceeded`; tổng giữ 4, còn 26, đã bán 0. |
| Nhiều user tranh tồn | E2E `never oversells when many buyers compete`: 24 user mua một đơn vị, tồn 10. | 10 `201`, 14 `409 Insufficient flash sale inventory`; 10 đơn và lượt giữ, còn 0. |
| Trả hàng khi hủy hoặc hết hạn | E2E `serializes competing confirmation and cancellation`, `lets only cancellation or expiration release an overdue reservation` và `rejects late confirmation and expires each reservation only once`. Sau e2e, dùng `ORD-02` và `EXP-01` trong [ma trận](./test-scenarios.md) để thử hủy và quét định kỳ trên hai đơn riêng của chiến dịch `02`. | Trước khi mua lại, tồn của mỗi ca trả về baseline; lượt giữ đổi sang `RELEASED` hoặc `EXPIRED` một lần, không tính vào hạn mức. E2E gọi trực tiếp logic hết hạn, còn `EXP-01` kiểm chứng worker đã thực sự quét. |

Ngưỡng mua mặc định là 5 request/user/10 giây, **bao gồm retry**. Nếu tự gửi 20 request với cùng user trên tiến trình test, đặt `RATE_LIMIT_PURCHASE_LIMIT` đủ cao **trước khi start**, hoặc dùng cấu hình Vitest ở trên. Không thay ngưỡng cho ca kiểm tra `429`.

## Bài tải: 100 đơn vị, 1.000 người mua

### Chuẩn bị và chạy

1. Dùng [seed mặc định](./test-data.md): chiến dịch `30000000-0000-4000-8000-000000000001` đang mở, giới hạn 2/người, 1.000 email `loadtest-*`. Không dùng chiến dịch này cho thử tay trong thời gian đo.
2. Sau khi xác minh `DATABASE_URL` là DB test dành riêng và dừng tiến trình ghi cũ, chạy các lệnh dưới đây. Dùng terminal test có `NODE_ENV` khác `production` cho các lệnh seed/reset.

   ```powershell
   pnpm run db:seed
   pnpm run loadtest:reset
   pnpm run build
   ```

3. Khởi động backend test. Nâng ngưỡng `auth` và `default` vì k6 đăng nhập 1.000 tài khoản từ một IP; ngưỡng mua 5/người đủ cho lượt đầu và retry. Giữ cache mặc định để đo theo cấu hình dưới đây, với prefix mới cho mỗi lần chạy. Tắt worker trong bài đo để tồn đã giữ không được trả lại trong lúc đối chiếu; xác minh không còn instance khác quét cùng DB. Không dùng cấu hình này cho kiểm thử worker hay production.

   ```powershell
   $env:RATE_LIMIT_AUTH_LIMIT = '5000'
   $env:RATE_LIMIT_GLOBAL_LIMIT = '5000'
   $env:RATE_LIMIT_PURCHASE_LIMIT = '5'
   $env:FLASH_SALE_CACHE_TTL_MS = '2000'
   $env:REDIS_KEY_PREFIX = "flash-sale-k6-$([guid]::NewGuid().ToString('N')):"
   $env:RESERVATION_EXPIRY_ENABLED = 'false'
   node dist\main.js
   ```

4. Trong terminal khác, chạy kiểm tra kết nối rồi mới chạy tải:

   ```powershell
   pnpm run tools:k6:smoke
   pnpm run tools:k6:purchase
   ```

   k6 chạy trong Docker, mặc định dùng `http://host.docker.internal:3000`. Nếu backend test chạy cổng khác, đặt `$env:K6_BASE_URL = 'http://host.docker.internal:3001'` (đổi theo cổng thực tế). Không dùng `localhost` trong URL từ container. Trước khi thử lại, dừng backend test, reset chiến dịch và dùng prefix mới; sau khi thử, chạy lại với worker bật nếu tiếp tục kiểm thử vòng đời.

### Kỳ vọng và cách đọc kết quả

[Script k6](../../tools/k6/purchase.js) đăng nhập theo lô 50, kiểm tra tồn trước tải, làm ấm kết nối rải trong 2 giây mặc định, rồi cho 1.000 VU gửi một lượt mua một đơn vị vào cùng mốc. Mỗi VU retry một lần với **cùng** khóa; do đó có 1.000 lượt mua đầu và 1.000 lượt retry, chưa kể login/warm-up. Teardown đợi 3 giây theo mặc định để không đọc snapshot cache cũ.

- Với fixture sạch và tất cả lượt mua đầu hoàn tất, kỳ vọng **100 `201`, 900 `409` do thiếu tồn**. Retry thành công giữ nguyên ID. Retry của người bị hết hàng vẫn `409` trong bài đo vì không trả tồn; lỗi ban đầu không lưu khóa. Không coi số lần trả `201` tính cả retry là số đơn.
- Script đặt `purchase_created <= STOCK`, yêu cầu không có HTTP ngoài `201`/`409` ở lượt mua, các check và replay phải đúng, tồn cuối phải cân bằng và hết khả dụng nếu đủ số người mua. Script không phân biệt `message` của các `409`; dùng số đếm và SQL để xác minh chính xác. `401`, `429`, `503`, lỗi mạng và thiếu lượt hoàn tất làm lần đo không đạt.
- Ngưỡng hồi quy mặc định là **p95 của lượt mua đầu < 10.000 ms**, không phải SLA hay kết quả đo. Ghi riêng latency của tag `name:purchase` và số lượt/s trong burst; không gộp thời gian đăng nhập, warm-up, retry hay teardown. Chỉ so sánh các lần chạy có cấu hình tương đương (phiên bản build, máy, số instance, `DATABASE_POOL_SIZE`, cấu hình Redis).
- Các tùy chọn sẵn có là `BUYERS`, `STOCK`, `FLASH_SALE_ID`, `WARMUP_WINDOW_MS`, `PURCHASE_P95_MS`, `CACHE_WAIT_SECONDS` và `PASSWORD`. Ví dụ đổi ngưỡng: `pnpm run tools:k6 run -e PURCHASE_P95_MS=5000 /scripts/purchase.js`. Đổi `STOCK` chỉ đổi giá trị script kiểm tra, không sửa tồn DB; đổi TTL cache thì cần đặt `CACHE_WAIT_SECONDS` lớn hơn TTL tính bằng giây. Giữ thời gian làm ấm và chờ trong khoảng keep-alive để không tạo đồng loạt kết nối TCP mới.

### Đối chiếu sau bài tải

Giữ nguyên worker tắt và chạy truy vấn [đối chiếu tồn kho](./api-testing.md#đối-chiếu-postgresql) cho chiến dịch `01`. Kỳ vọng `total/available/reserved/sold = 100/0/100/0`, `balanced = true` và tổng lượt giữ `ACTIVE = 100`. Kiểm tra thêm trong cùng phiên `psql`:

```sql
\set campaign '30000000-0000-4000-8000-000000000001'

SELECT o.status AS order_status, r.status AS reservation_status,
       COUNT(*) AS order_count, COUNT(DISTINCT o.user_id) AS buyer_count,
       SUM(r.quantity) AS held_units
FROM orders o
LEFT JOIN inventory_reservations r ON r.order_id = o.id
WHERE o.flash_sale_id = :'campaign'::uuid
GROUP BY o.status, r.status;

SELECT o.id
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
WHERE o.flash_sale_id = :'campaign'::uuid
GROUP BY o.id
HAVING COUNT(oi.id) <> 1 OR MIN(oi.quantity) IS DISTINCT FROM 1;

SELECT r.user_id, SUM(r.quantity) AS counted_units
FROM inventory_reservations r
JOIN flash_sales f ON f.id = r.flash_sale_id
WHERE r.flash_sale_id = :'campaign'::uuid AND r.status IN ('ACTIVE', 'CONFIRMED')
GROUP BY r.user_id, f.max_quantity_per_user
HAVING SUM(r.quantity) > f.max_quantity_per_user;

SELECT user_id, idempotency_key, COUNT(*)
FROM orders
WHERE flash_sale_id = :'campaign'::uuid AND idempotency_key IS NOT NULL
GROUP BY user_id, idempotency_key HAVING COUNT(*) > 1;
```

Truy vấn đầu phải có một nhóm `PENDING/ACTIVE` với 100 đơn, 100 người mua, 100 đơn vị giữ; ba truy vấn sau không trả hàng. Sau khi lưu kết quả, dùng `loadtest:reset` để dọn đúng chiến dịch; không xóa đơn trực tiếp vì cascade không tự chỉnh tồn kho.

## Quan sát Redis, PostgreSQL và log

- **Rate limit:** kiểm tra `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` và các bản có hậu tố `-auth`/`-purchase`. Khi `429`, kiểm tra `Retry-After*` đúng chính sách; nếu login trong k6 bị chặn, khởi động lại backend test với cấu hình bước 3 và prefix sạch, không tăng tải lên môi trường dùng chung.
- **Cache:** dùng `SCAN` và `PTTL` theo [hướng dẫn Redis](./seed-and-reset.md#4-cache-và-bộ-đếm-redis-giữa-hai-lần-chạy). Đối chiếu cache cũ với SQL và đọc lại sau TTL. Không dùng phản hồi đọc chiến dịch làm bằng chứng duy nhất về tồn kho.
- **DB và worker:** đối chiếu đơn/giữ hàng/tồn kho theo các truy vấn trên. Log `Purchase resolved to order …` cũng xuất hiện khi replay; đếm đơn theo PostgreSQL, không đếm dòng log. Khi có `503`, tìm `Purchase transaction timed out`. Khi có hết hạn, tìm `Expired order … and released inventory`; nếu không thấy chuyển trạng thái, kiểm tra `Reservation expiry scan failed` hoặc `Failed to expire reservation …`.
- **Mất kết nối Redis:** phân biệt lỗi bootstrap và lỗi sau khi app đang chạy; log có thể chứa `Rate limiting skipped, Redis unavailable` hoặc `Flash sale cache unavailable`. Chỉ mô phỏng mất Redis trên instance dành riêng cho ca, không dừng Redis dùng chung.
