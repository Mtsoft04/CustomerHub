# Kiến trúc backend CustomerHub

`apps/api` là ứng dụng NestJS 11, TypeScript strict và ESM trong pnpm
workspace. Web gọi API qua tiền tố `/api/v1`. Khi phát triển, Vite chuyển tiếp
`/api` đến NestJS tại `127.0.0.1:3000`.

```mermaid
flowchart LR
    Web[React và Vite] --> API[NestJS API]
    API --> Auth[AuthModule]
    API --> Workspaces[WorkspacesModule]
    API --> Customers[CustomersModule]
    API --> Health[HealthModule]
    Auth --> Database
    Workspaces --> Database
    Customers --> Database
    Health --> Database[DatabaseModule]
    Database --> Prisma[Prisma 7 và PrismaPg]
    Prisma --> PG[(PostgreSQL 18)]
    DBeaver[DBeaver] --> PG
```

- `config` xác thực môi trường, URL database, cổng và danh sách CORS.
- `database` cung cấp một `PrismaService` dùng chung và quản lý kết nối khi NestJS khởi động và tắt.
- `modules/health` kiểm tra kết nối thực qua `SELECT 1` và mô tả hợp đồng OpenAPI.
- `common/filters` chuẩn hóa lỗi HTTP thành mã trạng thái, tên lỗi và thời điểm. Chi tiết exception được giữ khỏi phản hồi và log lỗi kết nối.

Môi trường phát triển đọc tệp `apps/api/.env` và bind loopback. Production
nhận biến môi trường từ hệ thống triển khai, dùng log JSON, tắt Swagger và
mặc định chỉ chấp nhận request cùng origin từ trình duyệt. Khi triển khai
tách origin, cấu hình danh sách CORS cụ thể. Global validation pipe bật
chuyển đổi DTO và từ chối trường ngoài danh sách hợp lệ.

AuthModule xác thực mặc định bằng phiên Bearer. WorkspacesModule dùng
membership và role hiện tại để lọc dữ liệu thuộc workspace được cấp quyền.
Health check và login được đánh dấu công khai. CustomersModule áp dụng
cùng chính sách cho đọc, ghi và xóa mềm dữ liệu khách hàng, liên hệ.

Xem [xác thực và quyền workspace](../development/authentication.md).

Xem [thiết lập backend](../development/backend-setup.md) và
[kiến trúc database](database-architecture.md).
