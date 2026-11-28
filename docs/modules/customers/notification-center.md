# Trung tâm thông báo

Sau khi đăng nhập CustomerHub, chọn **Thông báo** trên thanh điều hướng.
Số cạnh biểu tượng chuông là số thông báo chưa đọc. Hộp thư gộp thông báo dành
cho bạn từ các workspace đang tham gia.

## Xem thông báo

- Dùng **Tất cả** hoặc **Chưa đọc** để lọc hộp thư. Chọn tiêu đề để mở hồ sơ,
  tab công việc hoặc lời nhắc cần xem.
- Chọn **Đánh dấu đã đọc** trên một mục hoặc **Đọc tất cả** cho toàn bộ hộp thư.
- Số chưa đọc và hộp thư tự cập nhật khi đang mở ứng dụng. Nếu mất luồng cập
  nhật, ứng dụng tự kết nối lại. Số chưa đọc cũng được làm mới định kỳ.

| Loại | Người nhận và thời điểm |
| --- | --- |
| Khách hàng được phân công | Người phụ trách mới khi gán trực tiếp, gán hàng loạt, gộp hồ sơ có chuyển người phụ trách hoặc workflow phân công. Gán lại cùng người không tạo thông báo mới. |
| Công việc đến hạn | Người được giao đang hoạt động khi công việc mở đến hạn, kể cả việc đã quá hạn khi khởi động hệ thống. Mỗi người nhận một thông báo cho cùng công việc và thời điểm đến hạn. |
| Lời nhắc chăm sóc đến hạn | Người phụ trách đang hoạt động của hồ sơ. Nếu chưa có người khả dụng, hệ thống dùng người thực thi quy tắc khi tài khoản đó vẫn còn hoạt động trong workspace. |

Máy chủ rà soát công việc và lời nhắc đến hạn mỗi 15 giây. Quyền truy cập hồ
sơ được kiểm tra khi người dùng mở liên kết. Mỗi tài khoản chỉ đọc hoặc cập
nhật thông báo của chính mình.

## Tùy chọn nhận

Chọn **Tùy chọn nhận** để bật hoặc tắt **Trong ứng dụng** và **Email** theo
từng loại sự kiện. Các lựa chọn dùng chung cho tài khoản trên mọi workspace.
Mặc định, hộp thư trong ứng dụng bật và email tắt. Thay đổi áp dụng cho lượt
mới. Khi tắt email, các email còn chờ của loại tương ứng được hủy.

## Bật gửi email trên máy chủ

CustomerHub sử dụng Resend để gửi email giao dịch. Điền các biến bên dưới trên
máy chủ API. Với môi trường local có thể dùng `apps/api/.env`. Khởi động lại
API sau khi cấu hình.

| Biến | Giá trị |
| --- | --- |
| `CUSTOMERHUB_RESEND_API_KEY` | API key gửi email của máy chủ |
| `CUSTOMERHUB_NOTIFICATION_FROM` | Địa chỉ người gửi đã xác minh, ví dụ `CustomerHub <notify@example.com>` |
| `CUSTOMERHUB_PUBLIC_ORIGIN` | Origin HTTPS của ứng dụng mà người nhận có thể mở, ví dụ `https://crm.example.com` |

Email được gửi đến địa chỉ của tài khoản đã bật nhận. Nội dung chỉ chứa lời
báo và liên kết đến thông báo. Người nhận đăng nhập để đọc chi tiết. Mỗi email
dùng khóa gửi riêng để lần thử lại không tạo nhiều thư. Hàng đợi giữ tối đa
ba lần thử trong vòng 12 giờ. [Cơ chế khóa gửi của Resend](https://resend.com/changelog/idempotency-keys)

Migration `20261128140000_notification_center` thêm `notifications` và
`notification_preferences` vào PostgreSQL. Bản API trước Phase 13 vẫn có
thể chạy với hai bảng mới. Dữ liệu đã ghi vào hai bảng được giữ khi quay lại
bản API trước.
