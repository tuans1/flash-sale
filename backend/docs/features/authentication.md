# Authentication

## Feature giải quyết vấn đề gì?

Authentication xác định người gọi request và cung cấp JWT để các API order/user biết request thuộc về user nào.

Feature này xử lý:

- đăng ký tài khoản;
- đăng nhập;
- phát JWT access token 15 phút;
- xác thực JWT trên toàn bộ protected route;
- từ chối token của user đã bị xóa;
- che giấu sự tồn tại của email khi đăng nhập sai.

Phạm vi hiện tại không có refresh token, session persistence, RBAC hoặc revoke token trước khi hết hạn.

## Entry points

- `POST /auth/register`
- `POST /auth/login`
- `GET /users/:id`
- `GET /users?email=`

Mã nguồn:

- Controller: `../../src/auth/controllers/auth.controller.ts`
- Auth service: `../../src/auth/services/auth.service.ts`
- Password: `../../src/auth/services/password.service.ts`
- JWT provider: `../../src/auth/providers/jwt-auth.provider.ts`
- User persistence: `../../src/users/services/users.service.ts`

## Đăng ký

### Happy path

1. `registerSchema` chuẩn hóa email bằng `trim()` và `toLowerCase()`.
2. Password phải có ít nhất 8 ký tự và tối đa 72 byte, không chứa NUL.
3. `StandardSchemaValidationPipe` reject unknown field như `role`.
4. `PasswordService` tạo bcrypt hash cost 12.
5. `UsersService.create()` insert user.
6. Unique index/constraint ở PostgreSQL xử lý email trùng.
7. `AuthService` phát JWT với `sub` là user ID.
8. Response trả access token, loại Bearer, TTL 900 giây và public user fields.

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Auth API
  participant P as PasswordService
  participant DB as PostgreSQL
  C->>API: POST /auth/register
  API->>API: Zod normalize email + validate password
  API->>P: bcrypt.hash(cost 12)
  P-->>API: passwordHash
  API->>DB: INSERT user
  alt Email chưa tồn tại
    DB-->>API: User
    API-->>C: 201 + JWT
  else Email đã tồn tại
    DB-->>API: Unique violation P2002
    API-->>C: 409 Email is already registered
  end
```

### Vì sao dùng unique index thay vì check trước?

`UsersService.create()` chỉ dựa vào database unique constraint thay vì kiểm tra `findUnique()` rồi insert.

Nếu cả hai request cùng đăng ký một email:

- cả hai đều có thể thấy email chưa tồn tại nếu chỉ dùng pre-check;
- nhưng chỉ một insert được commit;
- insert thứ hai nhận `P2002` và được map thành `409`.

Đây là cách phòng race tại database, không phụ thuộc thứ tự giữa các Node.js instance.

### Dữ liệu nhạy cảm

Password plaintext không được lưu. Chỉ public `UserResponseDto` được trả ra; `passwordHash` được loại khỏi response select.

## Đăng nhập

### Happy path

1. Email được normalize.
2. `UsersService.findCredentials()` tìm user và password hash.
3. `PasswordService.verify()` luôn chạy bcrypt một lần.
4. Nếu hash/credentials hợp lệ, phát JWT.
5. Sai password và unknown email đều trả `401 Invalid email or password`.

```mermaid
flowchart TD
  Request[POST /auth/login] --> Validate[Normalize email + validate body]
  Validate --> Find[Find user + passwordHash]
  Find --> Verify[bcrypt compare, luôn chạy]
  Verify -->|Valid| Issue[Issue 15-minute JWT]
  Verify -->|Invalid| SameError[401 Invalid email or password]
  Issue --> Response[200 Bearer token]
```

Unknown email vẫn chạy một dummy bcrypt hash. Điều này giảm nguy cơ attacker phân biệt email tồn tại bằng timing.

Một giới hạn: login unknown email và wrong password vẫn giống nhau ở response, nhưng dummy hash chỉ bù timing, không phải cơ chế chống brute-force mạnh.

## Xác thực protected route

Authentication module đăng ký global guard. `@Public()` chỉ được dùng trên register, login và root app route.

Khi request có `Authorization: Bearer ...`:

1. `JwtBearerProvider` kiểm tra chữ ký, algorithm và expiry.
2. Provider lấy `sub` từ claim.
3. Nó query user hiện tại từ PostgreSQL.
4. Nếu user không tồn tại, request bị `401`.

Điều này có nghĩa user đã bị xóa thì token cũ không còn hoạt động ngay, dù JWT chưa hết hạn.

Không có refresh token và không lưu revoked token. Vì vậy không thể thu hồi access token trước expiry bằng cơ chế application.

## Mã nguồn liên quan

- `../../src/app.module.ts`
- `../../src/auth/auth.module.ts`
- `../../src/auth/controllers/auth.controller.ts`
- `../../src/auth/services/auth.service.ts`
- `../../src/auth/providers/jwt-auth.provider.ts`
- `../../src/auth/dto/register.dto.ts`
- `../../src/auth/dto/login.dto.ts`
- `../../src/users/services/users.service.ts`
