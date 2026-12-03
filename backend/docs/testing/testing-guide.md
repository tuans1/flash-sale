# Hướng dẫn kiểm thử backend Flash Sale — Phase 1–5

Tài liệu này mô tả backend đang chạy theo mã nguồn, không phải các tính năng dự kiến. Các kết quả bên dưới là **kỳ vọng cần kiểm chứng**, không phải báo cáo của một lần chạy.

## Bắt đầu

1. Dùng [hướng dẫn chuẩn bị môi trường](./seed-and-reset.md) để tạo cơ sở dữ liệu local riêng, chạy migration, seed và khởi động backend cùng Redis.
2. Chọn [tài khoản và chiến dịch mẫu](./test-data.md). Ghi lại tồn kho và số đơn ban đầu trước các ca có ghi dữ liệu.
3. Chạy một lượt [kiểm thử API](./api-testing.md): đăng nhập, đọc chiến dịch, mua, đọc lại đơn và xác nhận hoặc hủy. Dùng PostgreSQL để đối chiếu ngay; API đọc chiến dịch có thể trả về tồn kho cũ trong thời gian cache.
4. Chạy [ma trận kịch bản](./test-scenarios.md) để kiểm tra lỗi, quyền sở hữu, vòng đời giữ hàng và rollback. Reset đúng phạm vi trước các ca cần tồn kho sạch.
5. Dùng [hướng dẫn kiểm thử đồng thời và tải](./concurrency-testing.md) cho các ca tranh chấp và bài 1.000 người mua. Chỉ chạy tải trên backend và dữ liệu dành riêng cho lần thử.

Xem [tổng quan chức năng và mô hình dữ liệu](./feature-overview.md) để biết lý do của từng kết quả kỳ vọng.

## Dùng bộ kiểm thử có sẵn

Chạy từ thư mục `backend`:

```powershell
pnpm run test
pnpm run test:e2e
```

- Unit test chạy bằng Vitest. E2E cần PostgreSQL đã chạy migration và Redis đang hoạt động. Chạy trên DB test riêng; không cần seed cho e2e, vì các bộ test tự tạo và dọn dữ liệu của mình.
- [Cấu hình e2e](../../vitest.config.e2e.ts) đọc `.env` và dùng `.env.test` nếu có. Các file chạy tuần tự; worker định kỳ bị tắt, cache bị tắt và ngưỡng rate limit được nâng mặc định. [Bộ test hiệu năng Phase 4](../../test/performance.e2e-spec.ts) đặt prefix Redis riêng và bật cache cùng các ngưỡng thấp cho những ca cần chúng.
- Chạy e2e kiểm tra logic hết hạn không thay thế cho việc kiểm tra **lịch quét thực tế**. Muốn kiểm tra lịch, giữ worker bật và làm theo ca `EXP-01` trong [ma trận](./test-scenarios.md).

Khi báo lỗi, ghi lại mã kịch bản, fixture, trạng thái HTTP, `message`, `Retry-After*` nếu có, ID đơn, thời điểm và kết quả truy vấn trước/sau. Không ghi mật khẩu, JWT hoặc URL kết nối có thông tin đăng nhập.
