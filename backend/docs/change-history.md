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

## [2026-12-13] SIGNIFICANT - Phase 2 Asynchronous Queue Processing

- Phase: Phase 2
- Summary: Chuyển SMTP delivery khỏi API request path và xử lý qua BullMQ worker
  process riêng trên Redis.
- Changes:
  - Thêm Redis environment validation, BullMQ Nest module, queue producer,
    stable job/correlation ID và `attempts: 1`.
  - Thêm worker entry point, configurable concurrency, durable-state processor,
    structured job log và graceful BullMQ lifecycle.
  - Thêm 6 worker test case; API/service test hiện xác minh enqueue success và
    failure boundary thay cho SMTP trong request path.
- Technical Decisions:
  - PostgreSQL tiếp tục là source of truth; BullMQ job chỉ chứa email ID và
    correlation ID.
  - API trả 503 khi enqueue thất bại và giữ record `PENDING`; chưa thêm outbox.
  - Retry/backoff, idempotency key và duplicate-provider protection thuộc
    Phase 3.
- File/folder Impact: `src/queue/`, `src/emails/`, `src/worker.module.ts`,
  `src/worker-main.ts`, `compose.yaml`, `.env.example`, `package.json`.
- Follow-up Actions:
  - Chạy Docker, migration, API, worker và xác minh mail thực tế trong Mailpit.
  - Test queue interruption với Redis/BullMQ thật.
- Verification:
  - `pnpm typecheck`, `pnpm test` (15 pass) và `pnpm build` pass.
  - Redis/PostgreSQL/Mailpit end-to-end chưa chạy do Docker daemon không khả
    dụng trong environment hiện tại.

## [2026-12-14] SIGNIFICANT - Phase 3 Retries và Duplicate Safety

- Phase: Phase 3
- Summary: Thêm bounded retry, provider error classification, request
  idempotency và manual failed-job replay.
- Changes:
  - Cấu hình BullMQ attempts/exponential backoff; lưu attempt count, last error
    category/message/time trong PostgreSQL.
  - Thêm `idempotencyKey` unique, payload conflict 409 và safe handling cho
    repeated/concurrent request cùng key.
  - Thêm conditional state transition, completed-job skip và
    `pnpm email:retry <email-uuid>` để replay failed job.
- Technical Decisions:
  - Permanent error dùng `UnrecoverableError`; transient error quay về `PENDING`
    cho đến khi cạn retry policy.
  - Stable job ID và PostgreSQL idempotency chỉ đạt at-least-once safety;
    không bảo đảm exactly-once nếu SMTP nhận mail trước khi state update.
- File/folder Impact: `prisma/`, `src/emails/`, `src/email-retry.ts`,
  `.env.example`, `package.json`, `docs/`.
- Follow-up Actions:
  - Chạy migration lên PostgreSQL thật và xác minh Redis/BullMQ/Mailpit
    retry/replay end-to-end khi Docker daemon khả dụng.
- Verification:
  - `pnpm typecheck`, `pnpm test` (32 pass), `pnpm lint`, `pnpm build`,
    `pnpm format:check` và `pnpm exec prisma validate` pass.
  - Local migration/Redis/Mailpit end-to-end chưa chạy do Docker daemon không
    khả dụng trong environment hiện tại.
