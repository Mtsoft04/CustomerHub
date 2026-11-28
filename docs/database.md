# PostgreSQL và DBeaver cho CustomerHub

PostgreSQL 18 chạy bằng Docker Compose và lưu dữ liệu trong volume
`customerhub_postgres_data`. API và DBeaver cùng truy cập PostgreSQL qua
`127.0.0.1`.

## Chạy dự án

Xem [thiết lập backend](development/backend-setup.md) để cấu hình
`apps/api/.env`, áp dụng migration và chạy NestJS. Kiểm tra kết nối tại
`http://localhost:3000/api/v1/health`.

Dùng `docker compose stop postgres` để dừng cơ sở dữ liệu khi cần. Volume
được giữ khi dừng hoặc khởi động lại container. Lệnh `docker compose down -v`
xóa volume và dữ liệu. Xem [quy trình sao lưu](database/migrations.md).

## Kết nối DBeaver

Chọn driver **PostgreSQL** để tạo kết nối, hoặc mở **Edit Connection** để
cập nhật kết nối có sẵn. Nhập các thông số dưới đây.

| Trường | Giá trị |
| --- | --- |
| Host | `127.0.0.1` |
| Port | `POSTGRES_PORT` trong `.env`, mặc định `5432` |
| Database | `POSTGRES_DB` trong `.env` |
| Username | `POSTGRES_USER` trong `.env` |
| Password | `POSTGRES_PASSWORD` trong `.env` |

Chọn **Test Connection** rồi mở SQL Editor và chạy truy vấn dưới đây.

```sql
SELECT current_database(), current_user, version();
```

Trên macOS, nếu các giá trị trong `.env` được viết theo dạng
`KEY=value`, có thể mở một phiên DBeaver từ thư mục gốc dự án bằng lệnh:

```sh
/Applications/DBeaver.app/Contents/MacOS/dbeaver -vars "$PWD/.env" \
  -con 'driver=postgres-jdbc|name=CustomerHub Docker|host=127.0.0.1|port=${POSTGRES_PORT}|database=${POSTGRES_DB}|user=${POSTGRES_USER}|password=${POSTGRES_PASSWORD}|save=false|savePassword=true|openConsole=true'
```

Phiên này dùng thông tin trong `.env` và chỉ tồn tại trong lần mở DBeaver
hiện tại.
