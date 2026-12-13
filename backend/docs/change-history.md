# Lịch sử thay đổi

Tài liệu này chỉ ghi các thay đổi implementation có ý nghĩa đã được xác minh
từ code thực tế. Không dùng để thay thế implementation roadmap, release note
hoặc nhật ký mọi commit.

## Quy tắc chung

- Entry mới nhất luôn nằm ở cuối file.
- Chỉ ghi thay đổi `BREAKING`, `SIGNIFICANT` hoặc `MINOR`.
- Dùng định dạng: `[YYYY-MM-DD] CATEGORY - Short Description`.
- Ghi implementation phase khi áp dụng được.
- Không ghi formatting, typo fix hoặc thay đổi internal quá nhỏ.
- Không suy đoán kết quả test hoặc migration action.
- Không sửa các entry lịch sử không liên quan.

## Mức độ thay đổi

### BREAKING

Dùng cho thay đổi không tương thích ngược. Entry phải gồm:

```md
[YYYY-MM-DD] BREAKING - Short Description

- Phase: Phase N, nếu áp dụng
- Summary:
- Previous Behavior:
- New Behavior:
- Reason:
- File/folder Impact with brief description:
- Migration / Follow-up Actions:
- Verification: các lệnh hoặc kiểm thử đã chạy thực tế; ghi rõ nếu chưa xác minh
```

### SIGNIFICANT

Dùng cho feature quan trọng, architectural change hoặc technical improvement
có ý nghĩa. Entry phải gồm:

```md
[YYYY-MM-DD] SIGNIFICANT - Short Description

- Phase: Phase N, nếu áp dụng
- Summary:
- Changes:
- Technical Decisions:
- File/folder Impact with brief description:
- Follow-up Actions: nếu có
- Verification: các lệnh hoặc kiểm thử đã chạy thực tế; ghi rõ nếu chưa xác minh
```

### MINOR

Dùng cho bug fix nhỏ hoặc refactor đơn giản, tối đa 1-3 bullet:

```md
[YYYY-MM-DD] MINOR - Short Description

- Phase: Phase N, nếu áp dụng
- Change/impact:
- Verification:
```

## Mục ghi

## [2026-12-12] SIGNIFICANT - Phase 1 Synchronous Email Baseline

- Phase: Phase 1
- Summary: Tạo NestJS ESM baseline có email API, Prisma persistence, state
  transition và SMTP delivery qua provider boundary.
- Changes:
  - Thêm validated environment, scripts, Docker Compose cho PostgreSQL/Mailpit
    và Prisma migration đầu tiên.
  - Thêm `POST /emails`, `GET /emails/:id`, repository, state transition và
    Nodemailer SMTP adapter.
  - Thêm 4 unit test và 5 Supertest API test.
- Technical Decisions:
  - Phase 1 gửi SMTP trực tiếp để xác minh persistence/provider baseline.
  - BullMQ, Redis, retry, idempotency và worker được giữ cho Phase 2+.
- File/folder Impact: `src/`, `test/`, `prisma/`, `compose.yaml`,
  `prisma.config.ts`, `.env.example`, `package.json`.
- Follow-up Actions:
  - Khởi động Docker daemon, chạy migration deploy và xác minh Mailpit nhận
    email trước khi đánh dấu completion criteria Phase 1 là đầy đủ.
- Verification:
  - `pnpm typecheck`, `pnpm test` (9 pass), `pnpm lint`, `pnpm build`,
    `pnpm format:check`, `pnpm exec prisma validate` pass.
  - HTTP smoke test trả 400 cho UUID không hợp lệ.
  - `pnpm prisma:migrate:deploy` chưa chạy thành công trong environment hiện tại
    vì database/Docker daemon không khả dụng.
