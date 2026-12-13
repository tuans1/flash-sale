# Email Processing & Delivery Backend

Backend học tập dùng NestJS để gửi email, lưu trạng thái bền vững và tách
provider qua interface nhỏ.

## Trạng thái hiện tại

Phase 1 đã được triển khai:

- NestJS ESM application có thể build và start.
- Environment được validate bằng Zod.
- PostgreSQL/Prisma lưu email và trạng thái `PENDING`, `PROCESSING`, `SENT`,
  `FAILED`.
- `POST /emails` validate request, lưu record và gửi trực tiếp qua SMTP.
- `GET /emails/:id` trả trạng thái hiện tại.
- Mailpit/PostgreSQL được khai báo trong `compose.yaml`.
- Unit test và Supertest API test đã được cấu hình.

Đây là synchronous baseline có chủ đích. Phase 2 sẽ chuyển SMTP delivery ra
khỏi HTTP request path bằng BullMQ worker. Redis và BullMQ chưa được cấu hình.

## Công nghệ

- TypeScript, Node.js và NestJS 12 ESM
- PostgreSQL và Prisma 7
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

```bash
pnpm start:dev
```

Gửi email baseline qua Terminal:

```bash
$body = @{
  recipient = "learner@example.test"
  subject   = "Phase 1"
  content   = "Hello Mailpit"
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

## Xác minh đã thực hiện

Các command type-check, Vitest, lint, build, format check và Prisma schema
validation đã pass. Migration PostgreSQL thật và nhận email trong Mailpit chưa
được xác minh trong environment hiện tại vì Docker daemon không chạy.

## Phạm vi

Frontend `frontend-react/` không thuộc email backend này. Chi tiết kiến trúc và
phase tiếp theo nằm trong [docs/implementation-roadmap.md](docs/implementation-roadmap.md).
