# Kiến trúc

## Trạng thái

Phase 3 đã triển khai retry, error classification và request idempotency trên
kiến trúc queue/worker Phase 2. PostgreSQL vẫn là source of truth; API chỉ lưu
và publish job, worker process gửi SMTP độc lập qua `@nestjs/bullmq`. Container
end-to-end vẫn chờ xác minh local.

## Quyết định công nghệ

| Vấn đề | Lựa chọn | Lý do |
| --- | --- | --- |
| API và dependency injection | NestJS 12 | Backend framework đã chọn |
| Ngôn ngữ | TypeScript với ESM và strict mode | Compiler configuration hiện có |
| Source of truth | PostgreSQL | Trạng thái email và retry metadata bền vững |
| Truy cập database | Prisma 7 | Đã cài và phù hợp với repository |
| Queue | BullMQ trên Redis | Hỗ trợ job lifecycle, retry, delayed job và concurrency |
| Validation | Zod | Đã cài, hỗ trợ API schema rõ ràng |
| Email integration | SMTP adapter và Mailpit | Giao hàng cục bộ lặp lại được, không cần credential thật |
| Testing | Vitest và Supertest | Đã cài, dùng cho unit/integration test |
| Local infrastructure | Docker Compose | Khởi động PostgreSQL, Redis và Mailpit đơn giản |

Prometheus, Grafana, tracing, deployment automation và nhiều email provider
được chủ ý trì hoãn.

## Kiến trúc tổng quan

```text
Client
  |
  v
NestJS API process
  |
  +-- Validate request
  +-- Ghi email record vào PostgreSQL
  +-- Publish tham chiếu job vào BullMQ
  +-- Trả acknowledgement cho request

Redis / BullMQ queue
  |
  v
NestJS worker process
  |
  +-- Đọc trạng thái email hiện tại từ PostgreSQL
  +-- Gửi qua EmailProvider
  +-- Lưu kết quả gửi và retry information
  +-- Trả thành công hoặc throw retryable failure

SMTP provider
  |
  v
Mailpit trong local development/testing
```

Queue chỉ lưu lượng thông tin tối thiểu để xác định công việc bền vững, thông
thường là email request ID. PostgreSQL vẫn là authoritative source; Redis không
được dùng như datastore nghiệp vụ dài hạn thứ hai.

## Component dự kiến

### Email API

Trách nhiệm:

- Validate recipient, subject, content và idempotency metadata.
- Tạo hoặc đọc email request đã lưu.
- Trả identifier và trạng thái hiện tại.
- Cung cấp status lookup chỉ đọc cho testing và recovery.

Trong Phase 1, service còn gửi SMTP trực tiếp sau khi lưu để có baseline có thể
kiểm thử. Từ Phase 2, API không chịu trách nhiệm:

- Gọi SMTP provider.
- Chạy retry.
- Thực hiện worker processing.

### Email Persistence

Trách nhiệm:

- Lưu request identity, email payload, trạng thái, timestamp, attempt count và
  thông tin lỗi gần nhất.
- Bảo đảm idempotency key là duy nhất.
- Hỗ trợ atomic state transition khi phù hợp.

Định nghĩa table và enum thực tế thuộc Prisma schema và migrations, không được
lặp lại trong tài liệu.

### Queue Producer — Phase 2 và Phase 3

Trách nhiệm:

- Publish job sau khi email record mới được lưu.
- Dùng email ID làm stable BullMQ job identifier và correlation identifier.
- Cấu hình bounded attempts và exponential backoff từ environment.
- Giữ completed/failed job để kiểm tra và replay thủ công.
- Làm caller nhận thấy lỗi khi publish queue thất bại.

### Worker — Phase 2 và Phase 3

Trách nhiệm:

- Đọc trạng thái email bền vững mới nhất.
- Bỏ qua công việc đã hoàn tất hoặc không hợp lệ cho transition hiện tại.
- Gọi email provider đã cấu hình.
- Cập nhật durable state theo kết quả provider.
- Phân loại provider failure là `TRANSIENT` hoặc `PERMANENT`.
- Đưa transient failure chưa cạn attempt về `PENDING` để BullMQ retry.
- Đưa permanent hoặc exhausted failure vào terminal `FAILED`.

Triển khai Phase 2 dùng một worker process với `WORKER_CONCURRENCY` trong khoảng
1-100. Nhiều worker instance là thí nghiệm ở giai đoạn sau.

### Email Provider

Bắt đầu với interface nhỏ như `send(email): Promise<ProviderResult>`.

Adapter dự kiến:

1. SMTP adapter cho Mailpit cục bộ.
2. Test double cho kịch bản success/failure xác định.

Provider abstraction ngăn chi tiết transport lan rộng trong worker. Không nên
phát triển thành provider-routing framework trước khi thực sự cần nhiều provider.

### Reliability và Observability

Dùng:

- Email ID được dùng xuyên suốt API, job và structured log như correlation ID.
- Structured log cho state transition và failure.
- Last error được lưu bền vững khi provider thất bại.
- `attemptCount`, error category và timestamp được lưu bền vững.
- Idempotency key có PostgreSQL uniqueness constraint; payload conflict trả
  HTTP 409.
- BullMQ completed/failed state được giữ để kiểm tra và replay.
- Health/readiness check chỉ sau khi infrastructure được thêm.

Metrics dashboard, distributed tracing và alerting bên ngoài không bắt buộc
trong các phase đầu.

## State Model

Mô hình trạng thái tối thiểu dự kiến:

```text
PENDING -> PROCESSING -> SENT
              |
              +--------> RETRYING/PENDING
              |
              +--------> FAILED
```

Tên trạng thái chính xác sẽ được chốt trong Prisma schema đầu tiên. Một state
phải thể hiện hành vi bền vững có thể quan sát; không thêm state chỉ để mô phỏng
BullMQ internals.

## Quyết định và trade-off quan trọng

### Modular monolith

API và worker là các process riêng trong cùng codebase. Thiết kế này tạo process
isolation mà không cần độ phức tạp triển khai và versioning của microservices.

### PostgreSQL là source of truth

Queue job có thể bị xóa hoặc retry, còn email record vẫn bền vững. Worker phải
kiểm tra persisted state trước khi thực hiện công việc không thể đảo ngược.

### At-least-once processing

BullMQ có thể giao một job nhiều lần. Vì vậy thiết kế giả định worker có thể
thực thi trùng và dùng stable job identity, state check và provider semantics
để giảm tác động không an toàn.

### Database/queue consistency

Phase 2 lưu PostgreSQL record trước rồi enqueue. Nếu Redis thất bại, API trả
503 và record còn ở `PENDING` để caller và operator không nhận nhầm thành
success. Chưa thêm transactional outbox; repeat/recovery tự động thuộc phase
sau.

### Phân loại lỗi provider

Timeout, lỗi kết nối và một số provider status error có thể là transient.
Validation và authentication error là permanent. Phân loại phải rõ ràng thay vì
retry mọi exception.

Phase 3 chuẩn hóa provider error thành `TRANSIENT` hoặc `PERMANENT`. SMTP
timeout/connection/4xx tạm thời là transient; authentication, rejection 5xx
không phải 421 và lỗi không xác định là permanent. Permanent error dùng
`UnrecoverableError` để BullMQ không tiêu phần retry còn lại.

### Idempotency và giới hạn exactly-once

PostgreSQL uniqueness constraint đảm bảo các request đồng thời cùng key chỉ tạo
một email record. Cùng key với payload khác trả 409. Stable BullMQ job ID và
terminal-state check ngăn completed job gửi lại.

Thiết kế này không chứng minh exactly-once tại SMTP: process có thể chết sau
khi provider nhận email nhưng trước khi durable `SENT` được lưu. API/worker chỉ
đạt at-least-once safety và yêu cầu provider idempotency support nếu cần bảo
đảm mạnh hơn.

## External Integration

| Integration | Mục đích | Hình thức ban đầu |
| --- | --- | --- |
| PostgreSQL | Trạng thái email và request idempotency | Local container |
| Redis | Điều phối BullMQ queue | Local container |
| Mailpit | Bắt và kiểm tra SMTP | Local container |

Development không cần external email provider credential.
