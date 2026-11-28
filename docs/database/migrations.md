# Migration PostgreSQL

Migration đầu tiên là `20261127000000_init_core_schema`. Trước khi áp dụng,
database local được kiểm tra và chưa có bảng nghiệp vụ hay lịch sử migration.
SQL được sinh từ Prisma Schema bằng `migrate diff --from-empty`, rà soát và
bọc trong transaction trước lần áp dụng đầu tiên.

Migration `20261127010000_add_auth_sessions` bổ sung cột xác thực vào
`users` và tạo `auth_sessions`. Hồ sơ đã có vẫn được giữ. Chỉ mục
`users_lower_email_idx` hỗ trợ tra cứu email literal không phân biệt hoa
thường và được quản lý trong SQL migration.

Chạy từ thư mục gốc repository.

```sh
pnpm --filter @customerhub/api db:format
pnpm --filter @customerhub/api db:validate
pnpm --filter @customerhub/api db:deploy
pnpm --filter @customerhub/api db:status
pnpm --filter @customerhub/api db:generate
```

Để so sánh database đã áp dụng với schema khai báo:

```sh
pnpm --filter @customerhub/api exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

Khi thay đổi mô hình, tạo migration mới trên database phát triển riêng có
shadow database. Rà soát SQL trước khi chạy trên database dùng chung.

```sh
pnpm --filter @customerhub/api db:migrate --name describe_change --create-only
```

Lưu schema và thư mục migration vào cùng commit. Giữ nguyên migration đã áp
dụng vì Prisma kiểm tra checksum. Với database có bảng chưa được quản lý,
đối chiếu schema và lập baseline phù hợp trước khi deploy. Khi có drift hoặc
Prisma đề nghị reset, dừng và kiểm tra lịch sử migration.

## Sao lưu trước thay đổi quan trọng

Volume giúp giữ database qua các lần chạy container. Tạo bản sao lưu riêng
trước thay đổi quan trọng và thử khôi phục trên database cách ly. Ví dụ
sao lưu local vào thư mục đã được Git bỏ qua:

```sh
mkdir -p backups
umask 077
docker compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > backups/customerhub.dump
```

Trong môi trường triển khai, quy định vị trí lưu trữ, mã hóa, thời hạn
giữ backup và kiểm tra khôi phục định kỳ.
