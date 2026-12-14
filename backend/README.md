# Email Processing & Delivery Backend

Backend học tập dùng NestJS để tiếp nhận email request, đưa công việc vào
BullMQ/Redis và gửi qua worker process riêng.

## Trạng thái hiện tại

Phase 3 đã được triển khai ở mức code:

- NestJS ESM application có thể build và start.
- Environment được validate bằng Zod.
- PostgreSQL/Prisma lưu email và trạng thái `PENDING`, `PROCESSING`, `SENT`,
  `FAILED`.
- `POST /emails` validate request, lưu record và enqueue BullMQ job; request
  không gọi SMTP trực tiếp.
- `GET /emails/:id` trả trạng thái hiện tại.
- Worker process độc lập nhận job, đọc durable state, gửi SMTP và cập nhật kết
  quả.
- Redis, Mailpit và PostgreSQL được khai báo trong `compose.yaml`.
- Worker concurrency, structured correlation log và graceful shutdown đã được
  cấu hình.
- Optional `idempotencyKey` tái sử dụng cùng durable email record; payload
  khác cùng key trả HTTP 409.
- BullMQ retry dùng bounded attempts và exponential backoff. Permanent error
  fail nhanh, transient error retry đến khi cạn policy.
- `attemptCount`, last error category/message/time được lưu trong PostgreSQL.
- Completed/failed job được giữ; CLI `email:retry` hỗ trợ replay thủ công.
- Unit test và Supertest API test đã bao phủ producer/worker boundary.

Xác minh end-to-end với container, Prisma migration và Mailpit vẫn chờ Docker
daemon khả dụng.

## Công nghệ

- TypeScript, Node.js và NestJS 12 ESM
- PostgreSQL và Prisma 7
- Redis, BullMQ và `@nestjs/bullmq`
- Zod, Vitest và Supertest
- Nodemailer với Mailpit cục bộ
- pnpm và Docker Compose

## Cài đặt

```bash
pnpm install
cp .env.example .env
pnpm prisma:generate
```

## Local infrastructure

```bash
pnpm infra:up
pnpm prisma:migrate:deploy
```

Mailpit UI: <http://localhost:8025>

## Chạy và kiểm tra

Chạy API và worker trong hai terminal riêng:

```bash
pnpm start:dev
```

```bash
pnpm start:worker:dev
```

Gửi email request qua Terminal:

```bash
$body = @{
  recipient = "learner@example.test"
  subject   = "Phase 3"
  content   = "Hello Mailpit"
  idempotencyKey = "phase-3-demo"
} | ConvertTo-Json

$response = Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3000/emails" `
  -ContentType "application/json" `
  -Body $body

$response | ConvertTo-Json -Depth 10
```

Kiểm tra code:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec prisma validate
```

Điều tra/replay job đã cạn retry:

```bash
# GET /emails/<id> cho biết status, attemptCount và lastErrorCategory
pnpm build
pnpm email:retry <email-uuid>
```

Chỉ chạy replay sau khi nguyên nhân provider/infrastructure đã được xử lý.
Command đặt email `FAILED` về `PENDING` bằng conditional update, xóa failed job
ứng với stable job ID và enqueue job mới với retry budget đầy đủ.

## Xác minh đã thực hiện

Các command type-check, Vitest, lint, build, format check và Prisma schema
validation đã được cấu hình. Phase 3 hiện có 32 test unit/API pass. Migration
PostgreSQL thật, Redis queue thực tế và nhận email trong Mailpit chưa được xác
minh trong environment hiện tại vì Docker daemon không chạy.

## Phạm vi

Frontend `frontend-react/` không thuộc email backend này. Chi tiết kiến trúc và
phase tiếp theo nằm trong [docs/implementation-roadmap.md](docs/implementation-roadmap.md).
