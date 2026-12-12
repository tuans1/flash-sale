# Hướng dẫn cho Copilot

## Phạm vi repository

Monorepo này chứa hai project độc lập:

- `backend/`: project học tập về xử lý và gửi email
- `frontend-react/`: frontend flash-sale hiện có (deprecated)

Xác định đúng project mục tiêu trước khi chỉnh sửa. Không sửa một project như
tác dụng phụ của công việc ở project còn lại.

## Quy trình làm việc với backend

Trước khi triển khai hoặc thay đổi hành vi backend:

1. Đọc `backend/docs/project-overview.md`.
2. Đọc các phần liên quan trong `architecture.md`, `workflows.md`,
   `testing.md`, `implementation-roadmap.md` và `change-history.md`.
3. Kiểm tra source code và configuration thực tế; tài liệu có thể chưa được cập
   nhật.
4. Chỉ triển khai task hoặc phase được yêu cầu trong roadmap.
5. Tuân theo pattern hiện có của NestJS ESM, TypeScript, Zod, Prisma và Vitest.

Không âm thầm triển khai tính năng từ các phase tương lai. Hỏi người dùng trước
khi đưa ra quyết định làm mở rộng đáng kể scope hoặc architecture.

## Nguyên tắc kỹ thuật

- Ưu tiên thiết kế đơn giản nhất vẫn đáp ứng mục tiêu học tập.
- Giữ API và worker process tách biệt, không chuyển sang microservices.
- Coi PostgreSQL là source of truth.
- Giả định queued job và external event có thể được giao nhiều lần.
- Báo lỗi rõ ràng; không âm thầm trả kết quả có vẻ thành công.
- Tránh dependency, abstraction, dashboard và infrastructure không cần thiết.
- Dùng package script và focused test hiện có trước khi thêm công cụ rộng hơn.
- Cập nhật tài liệu liên quan khi hành vi đã ghi trong tài liệu thay đổi.

## Bảo trì tài liệu

- Viết hoặc cập nhật project documentation bằng tiếng Việt theo phong cách
  trong `backend/docs/change-history.md`: ngắn gọn và thực tế. Giữ nguyên các
  technical term, category name, command, field name và code identifier bằng
  tiếng Anh khi dịch có thể gây khó hiểu hoặc mất tự nhiên.
- Áp dụng quy tắc ngôn ngữ này mỗi khi cập nhật documentation, kể cả phần tiếng
  Anh hiện có được chỉnh trong cùng task. Không dịch các file không liên quan
  trừ khi task yêu cầu cập nhật documentation toàn bộ.
- Feature mới: cập nhật workflow và roadmap status.
- Thay đổi architecture: cập nhật `architecture.md`.
- Testing approach mới: cập nhật `testing.md`.
- Phase hoàn thành: ghi chính xác phần đã triển khai và xác minh.
- Bug fix: chỉ cập nhật tài liệu nếu documented behavior thay đổi.
- Sau một implementation change có ý nghĩa, cập nhật
  `backend/docs/change-history.md`.
- Rà soát code change thực tế và phân loại thành `BREAKING`, `SIGNIFICANT`,
  `MINOR` hoặc không đáng ghi; không ghi các công việc chỉ nằm trong kế hoạch
  nhưng chưa được triển khai.
- Thêm đúng một entry mới ở cuối file cho change đáng ghi. Dùng mô tả chi tiết
  previous behavior/new behavior/impact/migration cho `BREAKING`, mức độ vừa
  phải cho `SIGNIFICANT`, và 1-3 bullet ngắn gọn cho `MINOR`.
- Ghi verification và follow-up action cần thiết chính xác. Không sửa các
  historical entry không liên quan.

## Báo cáo hoàn thành

Sau khi hoàn thành công việc backend, báo cáo:

1. Đã thay đổi gì và vì sao.
2. Hành vi hoạt động như thế nào.
3. Các technical concept liên quan.
4. Các test và command thực sự đã chạy.
5. Phần chưa xác minh hoặc công việc còn lại.
6. Change có được thêm vào `backend/docs/change-history.md` hay không.

## Quy tắc cho frontend

Với công việc frontend, đọc
`.github/instructions/frontend/frontend-react.instructions.md` và các
instruction file theo chủ đề trong cùng thư mục. Khi frontend sử dụng API, kiểm
tra backend controller và DTO thay vì tự suy đoán contract.
