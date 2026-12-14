# Hệ thống Xử lý & Gửi Email

## Mục đích

Đây là dự án backend cá nhân để học cách xây dựng hệ thống xử lý email bất
đồng bộ, đáng tin cậy.

Kịch bản học tập chính là gửi một yêu cầu email, lưu trạng thái, đưa công việc
gửi email vào queue, xử lý trong worker độc lập, rồi quan sát thành công, retry
và lỗi vĩnh viễn.

Dự án ưu tiên hiểu kỹ thuật, hành vi đúng và khả năng kiểm thử lặp lại hơn là
hoàn thiện nhiều tính năng nghiệp vụ.

## Trạng thái hiện tại

**Phase 3 retries và duplicate safety đã triển khai ở mức code; xác minh
container local của các phase còn chờ.**

Repository hiện có NestJS ESM application, Prisma schema/migration đầu tiên,
email API, BullMQ producer, worker process, SMTP adapter, test, scripts và
Docker Compose cho PostgreSQL/Redis/Mailpit. API lưu email ở `PENDING`, thực thi
request idempotency rồi enqueue job; worker đọc durable state, phân loại lỗi
provider và gửi SMTP độc lập với bounded retry.

Type-check, 32 test, lint, build, format check và Prisma schema validation được
dùng để xác minh code. Migration PostgreSQL thật, Redis queue thực tế và Mailpit
delivery chưa được xác minh trong environment phát triển hiện tại vì Docker
daemon không chạy.

Repository cũng có một React frontend flash-sale riêng, đang trỏ tới backend
đã bị loại bỏ trước khi chuyển hướng sang hệ thống email. Frontend đó không
thuộc hệ thống email và không xác định API backend mới.

## Mục tiêu học tập

- Tách xử lý HTTP request khỏi background processing.
- Dùng Redis và BullMQ để giao job qua queue.
- Chạy API process và worker process độc lập.
- Mô hình hóa trạng thái email bền vững trong PostgreSQL.
- Kiểm soát concurrency của worker và quan sát job lifecycle.
- Phân loại lỗi tạm thời và lỗi vĩnh viễn.
- Áp dụng retry và exponential backoff.
- Điều tra các job đã dùng hết retry policy.
- Ngăn request trùng lặp và tránh xử lý lặp không an toàn.
- Tích hợp SMTP thông qua provider abstraction nhỏ.
- Tái hiện và kiểm thử lỗi worker, Redis, database và provider.
- Chỉ giới thiệu delayed work, rate control và provider events sau khi luồng bất
  đồng bộ cơ bản đã ổn định.

## Vấn đề cốt lõi

Gửi email trực tiếp trong HTTP request khiến API latency và tính sẵn sàng phụ
thuộc vào external provider. Nếu request gặp lỗi, caller cũng có thể không biết
email đã được gửi hay chưa.

Service được lên kế hoạch sẽ tiếp nhận và lưu yêu cầu email, phản hồi nhanh, rồi
bàn giao xử lý cho background worker. Worker sẽ phản ánh kết quả qua trạng
thái bền vững.

## MVP thiết yếu

MVP bất đồng bộ hoàn chỉnh đầu tiên sẽ hỗ trợ:

- API REST tiếp nhận email request đã được validate.
- Lưu record email và trạng thái xử lý rõ ràng.
- Một queue cho job gửi email.
- Một worker process có thể chạy độc lập.
- Gửi email qua SMTP tới Mailpit cục bộ.
- Provider boundary có thể thay bằng test double.
- Kiểm soát worker concurrency.
- Trạng thái thành công và lỗi vĩnh viễn có thể quan sát.
- Structured logs với correlation giữa request và job.
- Unit test và integration test tập trung.

## Tính năng độ tin cậy

Các tính năng sau được thêm sau khi luồng bất đồng bộ cơ bản hoạt động:

- Phân loại retryable và non-retryable errors.
- Exponential backoff và giới hạn số lần thử.
- Khả năng kiểm tra failed job/DLQ.
- Idempotency key cho request lặp.
- Xử lý worker lặp một cách an toàn.
- Test lỗi provider, Redis, database và worker bị gián đoạn.

## Tính năng học tập ở giai đoạn sau

Các tính năng này có thể được triển khai sau khi các phase trước hoàn thành:

- Delayed hoặc scheduled email delivery.
- Provider rate limiting và queue throttling.
- Xử lý provider webhook an toàn với event trùng lặp.
- Queue metrics và load test tập trung.
- Transactional outbox nếu test phát hiện khoảng trống database/queue
  consistency mà giải pháp đơn giản hơn không xử lý được.
- Tích hợp provider thật sau khi SMTP cục bộ và failure handling ổn định.

## Ngoài phạm vi

Dự án ban đầu không bao gồm:

- Admin dashboard hoặc giao diện quản lý email.
- Đọc hoặc sắp xếp email nhận được.
- User account, authorization phức tạp hoặc multi-tenant.
- Marketing campaign, newsletter hoặc subscription.
- Billing, analytics hoặc editor cho email template.
- Nhiều email provider hoặc provider failover.
- Microservices, Kubernetes hoặc database riêng cho từng domain.
- Prometheus/Grafana, tracing, deployment automation hoặc high-volume testing
  như yêu cầu MVP.

## Định hướng công nghệ

| Nhóm | Công nghệ | Trạng thái |
| --- | --- | --- |
| Ngôn ngữ | TypeScript 6, strict mode | Đã cấu hình |
| Backend | NestJS 12, ESM | Phase 1 đã bootstrap |
| API validation | Zod | Đã cài |
| Persistence | PostgreSQL | Schema/migration Phase 1 |
| ORM | Prisma 7 | Đã cấu hình |
| Queue | BullMQ trên Redis | Phase 2 đã cấu hình |
| Scheduling | BullMQ delayed jobs | Phase sau |
| Gửi email | SMTP adapter | Phase 1 đã triển khai |
| Kiểm tra email cục bộ | Mailpit | Đã cấu hình, chưa xác minh trong environment hiện tại |
| Unit test | Vitest | Đã cấu hình và pass |
| API/integration test | Supertest | API test đã cấu hình và pass |
| Local infrastructure | Docker Compose | PostgreSQL/Redis/Mailpit đã cấu hình |

Các dependency hiện có sẽ được rà soát lại khi mỗi phase bắt đầu. Các thư viện
còn sót từ backend flash-sale trước đây sẽ không tự động được giữ nếu dự án
email không cần.

## Định hướng kiến trúc

Dùng modular monolith với entry point riêng để chạy API và worker. PostgreSQL
là source of truth cho trạng thái email; BullMQ/Redis là cơ chế giao việc.

Bắt đầu với một queue và một worker. Chỉ thêm concurrency, scheduling, event
processing hoặc infrastructure khác khi phase có mục tiêu học tập cụ thể và
test có thể lặp lại.

Xem [architecture.md](architecture.md) để biết component boundary và
[implementation-roadmap.md](implementation-roadmap.md) để biết kế hoạch theo
phase.

## Tiêu chí thành công

Dự án đạt mục tiêu ban đầu khi có thể:

1. Tiếp nhận và validate email request.
2. Lưu identifier và processing state.
3. Trả phản hồi mà không gửi email trong HTTP handler.
4. Đưa job vào queue và xử lý độc lập.
5. Gửi email tới Mailpit.
6. Ghi nhận thành công hoặc retry đã cạn.
7. Retry một lỗi tạm thời do provider được kiểm soát.
8. Tránh công việc trùng ngoài ý muốn khi request lặp.
9. Cho thấy lỗi worker, Redis và provider có thể quan sát.
10. Giải thích trade-off của queueing, retry, state transition và
    at-least-once processing.
