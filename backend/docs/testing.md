# Testing

## Trạng thái

Vitest và Supertest đã được cấu hình cho Phase 1. Hiện có 4 service unit test,
5 API test và PostgreSQL/Mailpit local infrastructure được khai báo. Queue,
worker và retry test vẫn thuộc phase sau.

## Cách tiếp cận

Dùng tầng kiểm thử nhỏ nhất nhưng đủ tin cậy cho từng hành vi:

1. **Unit test** cho validation, state transition, provider error
   classification và service decision.
2. **Integration test** cho Prisma persistence, BullMQ job creation và provider
   adapter boundary.
3. **API test** bằng Supertest cho HTTP validation, acknowledgement, status và
   idempotency.
4. **End-to-end local test** với PostgreSQL, Redis, Mailpit, API và worker cho
   toàn bộ delivery flow.
5. **Failure/concurrency test tập trung** sau khi luồng cơ bản ổn định.

Không thêm test framework khác nếu công cụ hiện có vẫn kiểm thử được kịch bản
cụ thể.

## Test Environment dự kiến

- PostgreSQL database riêng cho test
- Redis database/namespace riêng
- Mailpit SMTP server
- Provider double xác định để tạo lỗi có kiểm soát
- Cleanup rõ ràng; không dùng lệnh reset mang tính phá hủy với database chưa xác
  định

Container orchestration và package script sẽ được ghi trong backend README khi
đã triển khai.

## Kịch bản cốt lõi

### Gửi request

- Request hợp lệ được lưu và trả identifier.
- Recipient/content không hợp lệ trả 4xx và không lưu gì.
- Database failure không publish job.
- API trả phản hồi sau khi enqueue, trước khi SMTP delivery hoàn tất.

### Queue và Worker

- Email trong queue được worker nhận và gửi tới Mailpit.
- Một request tạo một logical BullMQ job.
- Worker concurrency không làm thay đổi email record không liên quan.
- Khi worker shutdown, worker ngừng nhận việc và hoàn tất hoặc giải phóng active
  work an toàn theo lifecycle đã cấu hình.

### Failure và Retry

- Transient provider error lập lịch thêm một attempt.
- Permanent provider error không tiêu retry budget.
- Recoverable provider failure cuối cùng thành công.
- Retry exhaustion ghi terminal failure và để lại failed job có thể kiểm tra.
- Khởi động lại worker không gửi lại delivery đã hoàn tất.

### Idempotency

- Request lặp cùng key trả cùng kết quả bền vững.
- Xử lý lặp một completed job không gây tác dụng.
- Các request đồng thời cùng key chỉ tạo một email record.
- Cùng key nhưng payload khác bị từ chối hoặc được xử lý rõ ràng.

### Infrastructure Failure

- Redis không khả dụng khi gửi request.
- Redis không khả dụng trong khi worker chạy.
- PostgreSQL không khả dụng khi worker xử lý.
- SMTP/Mailpit không khả dụng hoặc timeout.
- Worker bị gián đoạn trong lúc giao việc cho provider.

Mỗi kịch bản phải kiểm tra state có thể quan sát, không chỉ log hoặc mocked call.

### Kịch bản ở phase sau

- Delayed email chỉ chạy sau scheduled time.
- Delayed work đã cancel không được gửi.
- Provider event an toàn với duplicate.
- Rate limiting tạo backlog nhưng không làm mất công việc.
- Load test chỉ đo throughput và failure rate sau khi correctness test ổn
  định.

## Lệnh xác minh

Các lệnh Phase 1 hiện có:

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
pnpm format:check
pnpm exec prisma validate
```

Roadmap sẽ tiếp tục ghi các lệnh khi phase tương ứng được tạo:

- type/build check
- chạy unit/integration test
- chạy API/e2e test
- khởi động/dừng local infrastructure
- database migration và safe test reset

Không tuyên bố các lệnh này hoạt động trước khi chúng được cấu hình và thực sự
chạy thành công.

## Bằng chứng hoàn thành

Một implementation phase chỉ hoàn thành khi các kịch bản bình thường và lỗi dự
kiến có lệnh lặp lại được, đồng thời tài liệu khớp với code và kết quả test thực
tế.

Phase 1 đã ghi:

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm build`,
  `pnpm format:check` và `pnpm exec prisma validate` đều pass.
- 9 test đã pass.
- HTTP smoke test cho Zod UUID validation trả 400 đúng.
- Docker daemon không chạy nên migration deploy và Mailpit end-to-end chưa được
  xác minh trong environment hiện tại.
