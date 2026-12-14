---
name: "Meaningful code comments"
description: "Add concise, verified comments in Vietnamese that explain important code responsibilities, technical decisions, interactions, and edge cases."
applyTo: "backend/**/*.ts, frontend-react/**/*.ts, frontend-react/**/*.tsx"
---

# Quy tắc bổ sung comment cho code

## Mục tiêu

Khi generate hoặc hoàn thiện code, thêm comment vừa đủ để giúp developer hiểu:

- File hoặc component quan trọng chịu trách nhiệm gì trong hệ thống.
- Function tham gia vào execution flow nào và có side effect gì.
- Vì sao một quyết định kỹ thuật không hiển nhiên được sử dụng.
- Các component tương tác với nhau như thế nào.
- Error handling, concurrency, retry, idempotency và edge case hoạt động ra sao.

Comment phải dùng tiếng Việt. Giữ nguyên technical term, field name và code
identifier khi dịch có thể làm nghĩa khó hiểu hoặc không tự nhiên.

## Phân tích trước khi comment

Trước khi thêm hoặc sửa comment:

1. Đọc implementation và documentation liên quan.
2. Xác định project mục tiêu; không suy diễn frontend từ backend hoặc ngược lại.
3. Trace execution flow, dependency và state transition liên quan.
4. Đối chiếu test để phân biệt behavior đã xác minh với dự định hoặc limitation.
5. Chỉ mô tả behavior có thể kiểm chứng từ code hoặc documentation hiện tại.

Không viết comment chỉ dựa trên tên function.

## Ba mức comment

### File-level

Chỉ thêm header ngắn cho file có trách nhiệm hệ thống, interaction hoặc cơ chế
kỹ thuật quan trọng. Nêu rõ responsibility và 2-4 key behavior cần biết.

Bỏ qua DTO đơn giản, interface cơ bản, constants-only file, generated file và
utility nhỏ đã tự mô tả.

### Function-level

Ưu tiên comment cho function có:

- Business logic hoặc state transition.
- Database transaction/conditional update.
- Queue, worker, concurrency hoặc retry.
- Idempotency và duplicate safety.
- External integration.
- Error handling hoặc side effect không hiển nhiên.

Không comment getter, setter, constructor hoặc wrapper tầm thường.

### Inline

Chỉ giải thích WHY, trade-off hoặc constraint không thể nhìn thấy ngay:

- Vì sao dùng locking/conditional update.
- Transaction boundary và race condition.
- Retry, backoff hoặc failure classification.
- Recovery sau crash và giới hạn guarantee.
- Framework-specific behavior.
- Edge case có thể gây lỗi vận hành.

Không thêm comment lặp lại điều code đã nói rõ.

## Chính xác về guarantee

Không suy diễn guarantee mạnh hơn implementation:

- Stable job ID không đồng nghĩa exactly-once external execution.
- Transaction không tự động ngăn mọi race condition.
- Worker concurrency không đồng nghĩa mỗi job chạy trên một thread riêng.
- API acknowledgement không chứng minh background delivery đã hoàn tất.
- `PENDING`, `PROCESSING`, `SENT` và `FAILED` chỉ có ý nghĩa theo state transition
  được code thực sự thực thi.

## Bảo toàn code

Khi task là documentation-only, tuyệt đối không:

- Refactor hoặc reformat code không liên quan.
- Đổi tên, logic, API contract, schema, dependency hoặc configuration.
- Tạo abstraction hoặc sửa error handling.
- Thêm comment dựa trên behavior chưa được triển khai.

Chỉ thêm hoặc cải thiện comment; giữ runtime behavior nguyên vẹn.

## Mức độ phù hợp

- Ưu tiên vài comment có giá trị thay vì tối đa coverage.
- Giữ comment ngắn, rõ và tập trung vào WHY hơn WHAT.
- Theo style comment hiện có trong file.
- Nếu behavior chưa chắc chắn, nêu rõ limitation thay vì khẳng định.

## Quy trình theo module

Không comment toàn repository trong một thay đổi. Phân tích và nhóm theo execution
flow, ưu tiên entry point, business service, persistence, worker/queue, external
integration rồi infrastructure hỗ trợ. Chỉ xử lý module được yêu cầu và review
diff để bảo đảm phần code vẫn không thay đổi.

Sau mỗi module, nêu:

1. File đã cập nhật.
2. Responsibility và execution flow cần hiểu.
3. Technical decision và edge case quan trọng.
4. Xác minh diff chỉ thay đổi comment.
5. Các behavior chưa được kiểm chứng.
