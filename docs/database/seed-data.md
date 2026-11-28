# Dữ liệu demo phát triển

Seed tạo organization `customerhub-demo`, workspace `demo-workspace`, một
hồ sơ chủ sở hữu với một membership `OWNER`, 10 customer và 6 contact.
Customer gồm 5 cá nhân và 5 công ty với đủ bốn trạng thái nghiệp vụ.
Mọi tên đều là dữ liệu hư cấu và tất cả email dùng `example.com`.

Seed chỉ chạy với `NODE_ENV=development` và URL PostgreSQL qua loopback.
Áp dụng migration và sinh Prisma Client trước khi chạy.

```sh
pnpm --filter @customerhub/api db:deploy
pnpm --filter @customerhub/api db:generate
pnpm --filter @customerhub/api db:seed
```

Các bản ghi được nhận dạng bằng khóa duy nhất hoặc UUID fixture ổn định.
Seed dùng một transaction và PostgreSQL advisory lock theo transaction để
tuần tự hóa những lần chạy đồng thời. Chạy lại bổ sung fixture còn thiếu,
giữ thay đổi đã có và giữ nguyên số lượng khi bộ dữ liệu đã đầy đủ. Hồ sơ
chủ sở hữu chỉ là dữ liệu thử cho membership.
