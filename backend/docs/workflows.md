# Workflow

Phase 3 đã bổ sung retry/backoff và idempotency trên delivery path bất đồng bộ.
API chỉ lưu record và enqueue BullMQ job; worker riêng chịu trách nhiệm SMTP.

## 1. Gửi Email Request — Phase 3

### Trigger

Client gửi email request đã validate tới REST API.

### Component liên quan

- Email controller và service
- PostgreSQL/Prisma
- BullMQ queue producer
- Redis

### Các bước

1. Validate request payload.
2. Nếu có `idempotencyKey`, tìm request đã lưu.
3. Payload giống nhau trả cùng durable record; payload khác trả 409.
4. Nếu chưa tồn tại, lưu email record mới ở `PENDING`.
5. Tạo BullMQ job với job ID và correlation ID bằng email ID.
6. Trả durable record sau khi enqueue thành công.

### State change

`none -> PENDING`

### Xử lý lỗi

- Validation failure trả client error và không tạo record.
- Database failure trả lỗi và không publish job.
- Redis/enqueue failure trả 503; durable record vẫn ở `PENDING`.
- API không gọi SMTP nên provider failure không làm thay đổi HTTP response đã
  acknowledgement.

### Cân nhắc concurrency

Database uniqueness phải ngăn hai request cùng idempotency key tạo hai email
record riêng biệt. Stable BullMQ job ID ngăn enqueue cùng logical email tạo
job duplicate trong thời gian job còn được giữ.

## 2. Xử lý Email trong Queue

### Trigger

Worker nhận job từ BullMQ.

### Component liên quan

- Worker
- PostgreSQL/Prisma
- Email provider adapter
- SMTP/Mailpit

### Các bước

1. Đọc email record.
2. Xác nhận trạng thái hiện tại cho phép xử lý.
3. Dùng conditional update để đánh dấu processing và tăng attempt count.
4. Gửi email qua provider.
5. Ghi nhận thành công hoặc phân loại lỗi.
6. Phân loại provider lỗi. Transient error chưa cạn attempt chuyển email về
   `PENDING`; permanent hoặc exhausted error chuyển sang `FAILED`.
7. Throw error tương ứng để BullMQ retry hoặc đánh dấu job không thể phục hồi.
8. Hoàn tất job khi durable state đã được lưu.

### State change

`PENDING -> PROCESSING -> SENT`

Phase 3 cấu hình `EMAIL_JOB_MAX_ATTEMPTS` và exponential
`EMAIL_JOB_BACKOFF_MS`.

### Xử lý lỗi

- Record bị thiếu gây lỗi nhưng không gọi provider.
- Invalid state được xử lý idempotent thay vì tự động gửi lại.
- Transient provider error đưa email về `PENDING` và BullMQ lên lịch retry.
- Permanent hoặc exhausted provider error đưa email vào `FAILED`.
- Database failure sau khi gửi được báo riêng và không bị ghi đè thành lỗi
  provider.

### Cân nhắc concurrency

Cùng một logical job có thể thực thi nhiều lần. Cần stable job identity và
atomic state check; processing code không được giả định exactly-once delivery.

## 3. Retry và Retry Exhaustion

### Trigger

Worker throw một transient failure đã được phân loại.

### Các bước

1. BullMQ ghi nhận attempt.
2. Backoff đã cấu hình trì hoãn attempt tiếp theo.
3. Worker đọc durable state hiện tại và retry.
4. Khi thành công, email chuyển thành `SENT`.
5. Nếu hết attempt, job chuyển vào failed set/DLQ flow của BullMQ và email
   chuyển thành `FAILED`.

### State change

`PROCESSING -> RETRYING/PENDING -> PROCESSING -> SENT/FAILED`

### Xử lý lỗi

Durable record lưu failure category/message gần nhất, attempt count và timestamp
liên quan. Công cụ vận hành hoặc endpoint có thể kiểm tra failed item mà không
cần admin UI.

Completed/failed BullMQ job được giữ. Sau khi xử lý nguyên nhân, operator có thể
chạy `pnpm email:retry <email-uuid>` từ backend đã build. Command chỉ chấp nhận
email ở `FAILED`/`PENDING`, reset có điều kiện trạng thái `FAILED` và tạo job
mới với retry budget đầy đủ.

### Cân nhắc concurrency

Chỉ job hiện được phép advance durable state mới có thể thay đổi state. Retry
cũ không được ghi đè terminal state.

## 4. Request Idempotency

`idempotencyKey` là optional để giữ compatibility. Client muốn duplicate-safe
request nên gửi key ổn định cho cùng logical operation. Hai request đồng thời
cùng key cùng payload nhận cùng email ID. Khác payload trả 409 và không enqueue
job mới.

Key đã hoàn tất vẫn có thể được submit lại: API đọc cùng durable record và
stable job ID/terminal-state check ngăn worker gửi lại email đã `SENT`. Cơ chế
không bao phủ cửa sổ provider accepted nhưng database update chưa hoàn tất;
exactly-once SMTP cần provider idempotency semantics riêng.

## 5. Gửi Delayed Email — Phase sau

### Trigger

Client gửi thời điểm giao email hợp lệ trong tương lai.

### Các bước

1. Lưu request và scheduled time.
2. Tạo delayed BullMQ job.
3. BullMQ mở job khi delay kết thúc.
4. Workflow xử lý thông thường gửi email.

### Xử lý lỗi

Worker kiểm tra state hiện tại trước khi xử lý, nên công việc đã cancel hoặc đã
hoàn thành được bỏ qua an toàn.

### Cân nhắc concurrency

Cancellation và scheduler recovery phải được kiểm thử rõ ràng. Không thêm
distributed-lock riêng nếu chưa có nhiều scheduler process chứng minh nhu cầu.

## 6. Nhận Provider Event — Phase sau

### Trigger

Provider gọi webhook endpoint.

### Các bước

1. Kiểm tra provider signature đã cấu hình.
2. Validate và deduplicate provider event identifier.
3. Ánh xạ event tới email record.
4. Chỉ áp dụng state transition hợp lệ.
5. Lưu kết quả event và trả acknowledgement nhanh.

### Xử lý lỗi

Event lặp không gây tác dụng. Request không xác thực được bị từ chối; lỗi
database tạm thời không được báo là đã nhận vĩnh viễn.

### Cân nhắc concurrency

Provider retry có thể chạy đồng thời. Event uniqueness và conditional state
update ngăn tác dụng trùng.
