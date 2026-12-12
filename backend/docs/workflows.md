# Workflow

Mọi workflow trong tài liệu này đều ở trạng thái **đang lên kế hoạch** cho đến
khi implementation roadmap đánh dấu đã hoàn thành. Đây là hành vi dự kiến, không
phải tính năng đang tồn tại.

## 1. Gửi Email Request

### Trigger

Client gửi email request đã validate tới REST API, có thể kèm idempotency key.

### Component liên quan

- Email controller và service
- PostgreSQL/Prisma
- BullMQ producer

### Các bước

1. Validate request payload.
2. Tìm idempotency key nếu key được gửi kèm.
3. Nếu request tương ứng đã hoàn tất, trả kết quả hiện có.
4. Lưu email record mới ở pending state.
5. Publish queue job tham chiếu tới email record.
6. Trả identifier và acknowledgement.

### State change

`none -> PENDING`

### Xử lý lỗi

- Validation failure trả client error và không tạo record.
- Database failure trả lỗi và không publish job.
- Queue publication failure phải quan sát được. Triển khai đầu tiên phải xác
  định và kiểm thử recovery rule thay vì âm thầm báo thành công.
- Request lặp cùng idempotency key trả lại request ban đầu khi an toàn.

### Cân nhắc concurrency

Database uniqueness phải ngăn hai request cùng idempotency key tạo hai email
record riêng biệt.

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
3. Đánh dấu processing và ghi attempt.
4. Gửi email qua provider.
5. Ghi nhận thành công hoặc phân loại lỗi.
6. Hoàn tất job khi thành công.
7. Throw retryable error khi BullMQ cần lập lịch attempt tiếp theo.

### State change

`PENDING -> PROCESSING -> SENT`

Với retryable error, email trở về pending/retrying state và job được lập lịch
lại theo queue policy.

### Xử lý lỗi

- Record bị thiếu gây lỗi nhưng không gọi provider.
- Invalid state được xử lý idempotent thay vì tự động gửi lại.
- Transient network/provider error được retry.
- Permanent validation hoặc provider error đưa email vào failed state.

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

### Cân nhắc concurrency

Chỉ job hiện được phép advance durable state mới có thể thay đổi state. Retry
cũ không được ghi đè terminal state.

## 4. Gửi Delayed Email — Phase sau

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

## 5. Nhận Provider Event — Phase sau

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
