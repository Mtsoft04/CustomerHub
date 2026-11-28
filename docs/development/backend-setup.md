# Chạy backend CustomerHub

Môi trường đã kiểm thử dùng Node.js 26.10.0, pnpm 12.23.0, PostgreSQL 18.7,
NestJS 11 và Prisma 7. Chạy các lệnh dưới đây từ thư mục gốc repository.
Yêu cầu Node theo Prisma 7 là `^20.19 || ^22.12 || >=24.0`.

## Cấu hình môi trường

Root `.env` cung cấp cấu hình PostgreSQL cho Docker Compose. Nếu container
đã có dữ liệu, dùng đúng tài khoản và mật khẩu đã khởi tạo volume. Tạo
`apps/api/.env` từ `apps/api/.env.example` cho backend.

| Biến API | Cách cấu hình |
| --- | --- |
| `NODE_ENV` | Dùng `development` ở local, `production` trong hệ thống triển khai |
| `API_HOST` | Mặc định `127.0.0.1`. Development và test yêu cầu loopback |
| `API_PORT` | Mặc định `3000`. Vite proxy dùng cổng mặc định |
| `CORS_ORIGINS` | Danh sách origin HTTP(S) chính xác, phân cách bằng dấu phẩy. Mặc định cho phép Vite local ở development |
| `DATABASE_URL` | URL PostgreSQL với user, host và database. URL-encode username/password có ký tự đặc biệt |

Định dạng URL là `postgresql://<user>:<encoded-password>@<host>:<port>/<db>`.
Lấy host, port, user và database từ cấu hình Compose. Giữ URL trong tệp môi
trường đã được Git bỏ qua hoặc secret manager. Production lấy cấu hình
trực tiếp từ môi trường chạy.

## Khởi động và xác minh

```sh
docker compose ps
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @customerhub/api db:deploy
pnpm --filter @customerhub/api db:generate
pnpm --filter @customerhub/api db:seed
pnpm --filter @customerhub/api dev
```

Nếu container chưa chạy, mở Docker Desktop và dùng
`docker compose up -d --wait postgres`. Prisma CLI có thể tải schema engine
chính thức theo phiên bản khóa khi chạy lần đầu.

```sh
curl http://localhost:3000/api/v1/health
pnpm --filter web dev
```

Swagger UI dùng `http://localhost:3000/docs`. OpenAPI JSON dùng
`http://localhost:3000/docs-json`. Vite cũng chuyển tiếp health check tại
`http://localhost:5173/api/v1/health`.

`GET /api/v1/health` trả HTTP 200 khi `SELECT 1` thành công và HTTP 503
khi PostgreSQL không truy cập được. Phản hồi lỗi không chứa thông tin kết nối.

## Kiểm thử và build

```sh
pnpm --filter @customerhub/api lint
pnpm --filter @customerhub/api typecheck
pnpm --filter @customerhub/api test
pnpm --filter @customerhub/api build
pnpm --filter @customerhub/api start
pnpm --filter web build
```

`build`, `typecheck` và `start:dev` tự sinh Prisma Client từ schema.
Sau build, `start` chạy JavaScript từ `dist`. Với production, đặt
`NODE_ENV=production`, cung cấp URL bằng biến môi trường và áp dụng
migration trong bước triển khai trước khi chạy service. Swagger tắt khi
chạy production.

Xem [migration](../database/migrations.md), [seed](../database/seed-data.md)
và [DBeaver](../database.md).

Xem [xác thực và quyền workspace](authentication.md) để kích hoạt hồ sơ và thử các endpoint mới.
