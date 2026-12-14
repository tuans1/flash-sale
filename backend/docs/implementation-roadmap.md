# Implementation Roadmap

Đây là bộ theo dõi phát triển chính. Phase 1-3 đã được triển khai; xác minh
container cục bộ còn bị chặn do Docker daemon không chạy.

## Phase 1: Foundation và Synchronous Baseline

### Trạng thái

**Đã triển khai, xác minh local container còn chờ (`Implemented — partial verification`)**

### Mục tiêu

Tạo NestJS backend có thể chạy, email model bền vững, SMTP boundary và một
baseline path có thể kiểm thử trước khi thêm queue infrastructure.

### Learning Goals

- NestJS module, ESM và process bootstrap
- Zod request validation
- Prisma migration và persistence
- Email state transition
- Dependency boundary và provider test double
- Unit test và API test

### Tính năng

- Lệnh start/build/type-check cho backend
- Environment validation
- Email request API
- Tra cứu email status
- Email record lưu trong PostgreSQL
- SMTP/Mailpit provider adapter
- Provider double xác định cho test

Direct delivery baseline trong phase này chỉ được phép tồn tại nếu phase tiếp
theo loại bỏ nó khỏi HTTP request path.

### Công nghệ

- NestJS, TypeScript, Zod
- PostgreSQL và Prisma
- SMTP và Mailpit
- Vitest và Supertest
- Docker Compose cho PostgreSQL và Mailpit cục bộ

### Implementation Tasks

1. [x] Tạo NestJS bootstrap và root module.
2. [x] Thêm script start, build, type-check, unit test, format/lint.
3. [x] Thêm environment configuration đã validate và `.env.example`.
4. [x] Thêm Docker configuration cho PostgreSQL và Mailpit.
5. [x] Định nghĩa Prisma email model và migration đầu tiên.
6. [x] Tạo email module, API DTO schema và status response.
7. [x] Tạo `EmailProvider` interface nhỏ và SMTP adapter.
8. [x] Tạo persistence và baseline delivery dưới dạng service có thể test.
9. [x] Thêm unit test cho validation và state transition.
10. [x] Thêm Supertest cho submission hợp lệ và không hợp lệ.
11. [ ] Xác minh Mailpit nhận một email cục bộ.
12. [x] Ghi các lệnh setup và test thực thi được.

### Hành vi hệ thống dự kiến

Ứng dụng khởi động với local configuration đã validate. Request hợp lệ tạo
email record bền vững; input không hợp lệ không tạo record. Provider boundary
gửi mail cục bộ tới Mailpit và báo lỗi rõ ràng.

### Kịch bản kiểm thử

- Request hợp lệ tạo đúng một record.
- Request không hợp lệ trả 4xx và không tạo record.
- SMTP success có thể thấy trong Mailpit.
- SMTP failure để lại durable state chính xác.
- Database failure được báo ra thay vì trả success giả.

### Completion Criteria

- Build và focused test pass bằng các lệnh đã tài liệu hóa.
- Prisma migration đã tạo; áp dụng lên PostgreSQL trống còn chờ xác minh vì
  Docker daemon không chạy trong environment hiện tại.
- API lưu và đọc được email state.
- Có một test email trong Mailpit — còn chờ xác minh local container.
- README và project overview không tuyên bố hành vi bất đồng bộ đang có.

### Ngoài phạm vi

BullMQ, Redis queueing, retry policy, scheduling, idempotency, real provider,
metrics và load testing.

### Dependencies

Không có.

## Phase 2: Asynchronous Queue Processing

### Trạng thái

**Đã triển khai, xác minh container local còn chờ (`Implemented — partial verification`)**

### Mục tiêu

Loại delivery khỏi request path và xử lý email job trong worker độc lập bằng
BullMQ và Redis.

### Learning Goals

- Producer/consumer design
- Queue/job lifecycle
- Process độc lập
- Worker concurrency
- Graceful shutdown
- Correlation giữa request, job và log

### Tính năng

- Một BullMQ email queue
- Stable job identifier
- API producer
- Worker entry point độc lập
- Concurrency cấu hình được
- Queue và worker shutdown lifecycle
- Durable processing state transition

### Công nghệ

- Redis
- BullMQ và NestJS integration
- PostgreSQL, Prisma và Mailpit hiện có

### Implementation Tasks

1. [x] Thêm Redis và BullMQ configuration với startup validation.
2. [x] Thêm Redis vào Docker infrastructure cục bộ.
3. [x] Tạo queue module và email producer.
4. [x] Refactor API để chỉ lưu và enqueue, không gọi SMTP.
5. [x] Tạo worker bootstrap và consumer.
6. [x] Đọc durable state trước khi xử lý từng job.
7. [x] Thêm worker concurrency configuration có giới hạn.
8. [x] Thêm structured request/job correlation identifier.
9. [x] Cài graceful shutdown cho API và worker.
10. [ ] Kiểm thử end-to-end đường API/queue/worker/Mailpit.
11. [x] Kiểm thử Redis enqueue và PostgreSQL failure boundary bằng unit/API
       test; tích hợp infrastructure thật còn chờ.

### Hành vi hệ thống dự kiến

API acknowledgement cho durable queued work trước khi provider delivery hoàn
tất. Worker được chạy riêng nhận job, gửi qua SMTP và cập nhật terminal state.
Dừng worker không làm mất queued work.

### Kịch bản kiểm thử

- HTTP acknowledgement xảy ra trước delivery.
- Worker xử lý một queued email.
- Khởi động lại worker xử lý phần công việc còn lại.
- Concurrency setting được tuân thủ.
- Redis failure lúc enqueue được báo ra.
- Provider failure thấy được trong durable state và queue state.

### Completion Criteria

- API và worker chạy bằng các lệnh riêng.
- Mailpit chỉ nhận email qua worker — code đã tách, local delivery còn chờ xác
  minh.
- Có thể kiểm tra cả queue state và email state; queue state giữ BullMQ
  completed/failed job để kiểm tra Phase 2.
- Processor test xác nhận state `PROCESSING` bị worker trước đó gián đoạn được
  tiếp tục; interruption thực tế với container còn chờ.

### Ngoài phạm vi

Automatic retry/backoff, idempotency key, delayed job, rate limiting và webhook.

### Dependencies

Phase 1.

## Phase 3: Retries và Duplicate Safety

### Trạng thái

**Đã triển khai, xác minh container local còn chờ (`Implemented — partial verification`)**

### Mục tiêu

Làm cho repeated API request và worker at-least-once execution an toàn, đồng
thời phục hồi lỗi provider đã phân loại bằng bounded retry.

### Learning Goals

- Retryable và permanent error
- Exponential backoff
- BullMQ failed job
- Request idempotency
- Conditional state transition
- At-least-once processing

### Tính năng

- Bounded retry và backoff
- Error classification
- Terminal `FAILED` state
- Failed-job/DLQ inspection
- Idempotency key uniqueness
- Duplicate job execution an toàn
- Retry metadata trong durable email state

### Công nghệ

- BullMQ retry và failed-job capability
- PostgreSQL uniqueness constraint và conditional update
- Provider double hiện có cho failure injection xác định

### Implementation Tasks

1. [x] Định nghĩa transient và permanent provider failure category.
2. [x] Cấu hình retry attempt và exponential backoff.
3. [x] Thêm durable attempt và last-error metadata.
4. [x] Ngăn stale work ghi đè terminal state.
5. [x] Thêm idempotency key và uniqueness constraint.
6. [x] Cài behavior cho repeated request, gồm payload conflict.
7. [x] Test xử lý lặp completed job.
8. [x] Thêm retry-exhaustion behavior có thể kiểm tra.
9. [x] Ghi cách điều tra và replay failed email thủ công.

### Hành vi hệ thống dự kiến

Transient failure được retry mà không tạo email request thứ hai. Permanent
error fail nhanh. Job cạn attempt được đưa vào terminal state có thể kiểm tra.
Submission lặp hoặc completed-job delivery không tạo duplicate effect.

### Kịch bản kiểm thử

- Transient error thất bại, retry và thành công.
- Permanent error không được retry.
- Attempt đạt giới hạn và chuyển failed.
- Concurrent request cùng idempotency key tạo một record.
- Cùng key với content khác được xử lý rõ ràng.
- Xử lý job đã `SENT` không gửi lại.

### Completion Criteria

- Mọi kịch bản duplicate và retry pass qua test lặp lại được.
- Last failure và attempt information được lưu.
- Exhausted job có thể kiểm tra.
- Tài liệu nêu rõ giới hạn idempotency phía SMTP provider bên ngoài.

### Ngoài phạm vi

Delayed delivery, rate limiting, provider webhook và transactional outbox.

### Dependencies

Phase 2.

## Phase 4: Delayed Delivery và Controlled Throughput

### Trạng thái

**Đang lên kế hoạch (`Planned`)**

### Mục tiêu

Khám phá job theo thời gian và kiểm soát tài nguyên mà không thêm scheduler
framework riêng.

### Learning Goals

- Delayed job
- Queue backlog và backpressure
- Provider throttling
- Cancellation và state validity
- Trade-off của concurrency

### Tính năng

- Future delivery time
- BullMQ delayed job
- Cancellation/invalidation an toàn trước khi xử lý
- Rate/concurrency limit cấu hình được
- Missed-delay recovery theo hành vi Redis/BullMQ

### Công nghệ

- BullMQ delayed job và limiting
- Redis, worker, PostgreSQL và provider hiện có

### Implementation Tasks

1. Mở rộng request validation và persistence với delivery time.
2. Tạo delayed job thay vì immediately available job.
3. Xác minh worker không xử lý trước scheduled boundary.
4. Thêm cancellation cho pending delivery.
5. Thêm rate/concurrency configuration và mô tả trade-off.
6. Kiểm thử restart và delayed-job recovery.
7. Chỉ thêm scheduler/locking tối thiểu khi measured behavior chứng minh nhu cầu.

### Hành vi hệ thống dự kiến

Future email chỉ chạy sau configured time, tồn tại qua queue/worker restart và
bị bỏ qua nếu durable state không còn cho phép delivery. Provider pressure được
kiểm soát bằng queue control thay vì gửi song song không giới hạn.

### Kịch bản kiểm thử

- Email không được gửi sớm.
- Email available sau configured delay.
- Cancelled delayed email không được gửi.
- Worker restart giữ scheduled job.
- Rate/concurrency limit tạo backlog có kiểm soát.

### Completion Criteria

- Scheduling và cancellation lặp lại được trong automated/local test.
- Missed/stale work có recovery rule rõ ràng.
- Không có custom distributed scheduler nếu chưa chứng minh nhu cầu.

### Ngoài phạm vi

Recurring job theo lịch, bulk campaign, multi-tenant throttling và distributed
lock không cần thiết.

### Dependencies

Phase 2 và 3.

## Phase 5: Provider Event và Operational Experiment

### Trạng thái

**Đang lên kế hoạch (`Planned`)**

### Mục tiêu

Học cách xử lý external event an toàn với duplicate và dùng operational
experiment nhỏ để hiểu queue health và load behavior.

### Learning Goals

- Webhook verification và duplicate delivery
- Event-state mapping
- Queue metrics
- Throughput, backlog và saturation
- Failure investigation

### Tính năng

- Provider webhook endpoint nếu có event-capable provider hoặc simulator
- Event identifier uniqueness
- Delivery event state update
- Queue count và metrics endpoint/log summary đơn giản
- Focused load/smoke scenario

### Công nghệ

- NestJS/HTTP stack hiện có
- Provider event fixture hoặc local simulator
- k6 tùy chọn sau khi correctness test ổn định

### Implementation Tasks

1. Xác định provider event boundary và signature verification.
2. Thêm event uniqueness và duplicate handling.
3. Áp dụng conditional delivery-state transition.
4. Test out-of-order và repeated event.
5. Expose hoặc ghi queue depth, completion và failure count.
6. Thêm load scenario nhỏ với target ngoài production rõ ràng.
7. Ghi bottleneck và trade-off quan sát được.
8. Chỉ cân nhắc transactional outbox dựa trên bằng chứng từ failure test.

### Hành vi hệ thống dự kiến

Repeated provider event không gây duplicate effect; invalid transition bị từ
chối. Có thể quan sát queue health và focused load behavior mà không cần
production monitoring platform.

### Kịch bản kiểm thử

- Signed event hợp lệ cập nhật delivery state.
- Duplicate event không gây tác dụng.
- Invalid signature bị từ chối.
- Out-of-order event không làm state lùi.
- Bounded load test báo failure, latency và backlog.

### Completion Criteria

- Event behavior xác minh được mà không cần production credential thật.
- Metrics/summary đủ để kiểm tra queue health.
- Load test có giới hạn và cách diễn giải rõ ràng; không được xem là khẳng định
  production capacity.

### Ngoài phạm vi

Grafana dashboard, distributed tracing, production alerting, deployment
automation, nhiều provider và high-volume capacity certification.

### Dependencies

Phase 2 và 3. Chỉ phụ thuộc Phase 4 nếu event path được test có delayed work.
