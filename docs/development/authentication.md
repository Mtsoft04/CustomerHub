# Xác thực và quyền workspace

API yêu cầu định danh mặc định. Health check và đăng nhập là hai endpoint
công khai. Xác thực dùng phiên Bearer có thời hạn tuyệt đối 8 giờ. PostgreSQL
lưu SHA-256 của token ngẫu nhiên 256 bit. Đăng xuất thu hồi phiên hiện tại.
Cấp lại mật khẩu tăng `auth_version`, làm mất hiệu lực mọi phiên cũ. Mỗi
request xác minh lại thời hạn, trạng thái tài khoản và phiên bản mật khẩu.

Mật khẩu được băm bằng scrypt với salt ngẫu nhiên. API giới hạn đăng nhập
10 yêu cầu mỗi 60 giây theo IP trên mỗi instance. Khi triển khai nhiều
instance, cấu hình giới hạn dùng chung ở gateway. Dùng TLS ngoài môi trường
loopback. Giữ Bearer token trong bộ nhớ của client và tránh ghi token, mật
khẩu hoặc phản hồi đăng nhập vào log.

## Kích hoạt hồ sơ hiện có

Áp dụng migration và chạy API từ gốc repository.

```sh
pnpm --filter @customerhub/api db:deploy
pnpm --filter @customerhub/api dev
```

Seed tạo hồ sơ `customerhub-demo-owner@example.com` cho development.
Operator phải cấp mật khẩu trước khi hồ sơ có thể đăng nhập. Lệnh
`auth:set-password` chỉ áp dụng cho hồ sơ `ACTIVE` đã tồn tại, không nhận mật
khẩu qua tham số dòng lệnh. Email được so sánh không phân biệt hoa thường.
Nếu có nhiều hồ sơ trùng sau khi đổi chữ thường, lệnh và đăng nhập đều từ chối.

Trên zsh, nhập mật khẩu 15–128 ký tự từ prompt ẩn:

```zsh
if read -rs 'CUSTOMERHUB_PASSWORD?Mật khẩu mới:Maloowta@gmail.com '; then
  printf '\n'
  printf '%s\n' "$CUSTOMERHUB_PASSWORD" | pnpm --filter @customerhub/api auth:set-password customerhub-demo-owner@example.com
fi
unset CUSTOMERHUB_PASSWORD
```

Chạy `pnpm --filter web dev` rồi mở `http://localhost:5173/`. Đăng nhập bằng
email và mật khẩu vừa đặt để chọn workspace. Danh sách thành viên xuất hiện
khi người dùng có vai trò `OWNER` hoặc `ADMIN` trong workspace đó. Phiên chỉ
nằm trong bộ nhớ trình duyệt, vì vậy tải lại trang sẽ yêu cầu đăng nhập lại.

Để thử API trực tiếp, mở `http://localhost:3000/docs`. Gọi login rồi dùng
**Authorize** để nhập riêng giá trị `accessToken`.

## Endpoint

| Phương thức và đường dẫn | Quyền |
| --- | --- |
| `POST /api/v1/auth/login` | Công khai, cần email và mật khẩu hợp lệ |
| `GET /api/v1/auth/me` | Phiên còn hiệu lực |
| `POST /api/v1/auth/logout` | Phiên còn hiệu lực, thu hồi phiên và trả 204 |
| `GET /api/v1/workspaces` | Chỉ trả workspace có membership của người dùng |
| `GET /api/v1/workspaces/:workspaceId` | Mọi role trong workspace đã chọn |
| `GET /api/v1/workspaces/:workspaceId/members` | `OWNER` hoặc `ADMIN` tại workspace đã chọn |

Workspace thiếu quyền và workspace không tồn tại đều trả 404. Các danh
sách trả tối đa 50 mục, dùng `nextCursor` làm tham số `after` cho trang
tiếp theo. Role và phạm vi workspace được lấy từ PostgreSQL trên từng
request.

Tài khoản `INACTIVE` hoặc `SUSPENDED` bị từ chối ngay. Khi vận hành quy
trình thay đổi trạng thái, tăng `auth_version` nếu cần thu hồi vĩnh viễn
các phiên trước khi kích hoạt lại. Việc dọn phiên hết hạn, khôi phục mật
khẩu, MFA và đăng ký là các hạng mục tiếp theo.

## Kiểm thử tích hợp

```sh
CUSTOMERHUB_DB_TEST=1 pnpm --filter @customerhub/api test
```

Suite dùng PostgreSQL local đã migrate. Có thể chỉ định `TEST_DATABASE_URL`
để dùng database local chuyên cho kiểm thử. Fixture chạy trong giao dịch
rollback. Suite kiểm tra sai mật khẩu và token, quyền chéo workspace, đổi
vai trò, khóa tài khoản, thu hồi phiên, hết hạn và giới hạn đăng nhập.
