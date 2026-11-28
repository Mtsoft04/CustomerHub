# Tự động hóa chăm sóc khách hàng

Trong CustomerHub, mở workspace rồi chọn **Tự động hóa**. Mỗi quy tắc áp dụng
cho một workspace. OWNER và ADMIN có thể cấu hình tối đa 25 quy tắc, mỗi quy
tắc có từ 1 đến 8 hành động.

## Tạo quy tắc

1. Chọn **Thêm quy tắc** và đặt tên.
2. Chọn sự kiện và các điều kiện cần khớp.
3. Thêm hành động. Dùng nút mũi tên để thay đổi thứ tự chạy.
4. Chọn **Bật ngay** để nhận sự kiện mới khi lưu. Có thể bật hoặc tắt sau từ
   danh sách quy tắc.

| Sự kiện | Khi quy tắc được xét |
| --- | --- |
| Khi tạo khách hàng | Hồ sơ mới được lưu qua màn hình Khách hàng hoặc nhập CSV/XLSX. |
| Khi đổi trạng thái khách hàng | Trạng thái thực sự đổi qua sửa hồ sơ, cập nhật hàng loạt hoặc nhập CSV/XLSX cập nhật hồ sơ. |
| Khi chuyển giai đoạn bán hàng | Cơ hội đang có chuyển sang một giai đoạn khác. |
| Chạy thủ công | Quản trị viên chọn **Chạy quy tắc** trên dòng quy tắc và nhập mã khách hàng chính xác. |

Loại và trạng thái khách hàng được xét tại thời điểm sự kiện xảy ra. Với sự kiện
bán hàng, có thể thêm điều kiện giai đoạn đích. Tất cả điều kiện đã chọn phải
đồng thời khớp. Chọn **Bất kỳ** để bỏ qua một điều kiện.

| Hành động | Cách hoạt động |
| --- | --- |
| Phân công khách hàng | Chọn thành viên đang hoạt động và có quyền ghi. Giữ người phụ trách hiện tại theo mặc định. Có thể bật tùy chọn thay thế. |
| Đổi trạng thái khách hàng | Đặt trạng thái mới và ghi thay đổi vào audit. Thay đổi do workflow tạo ra dừng ở quy tắc hiện tại để tránh vòng lặp. |
| Tạo công việc | Tạo việc trong hồ sơ. Việc được giao cho người đang phụ trách tại bước này nếu họ còn hoạt động và có quyền ghi. Nếu chưa có người phù hợp, công việc để trống người được giao. |
| Tạo lời nhắc chăm sóc | Lưu lời nhắc trong workspace và gắn với hồ sơ khách hàng. |

Hạn của công việc và lời nhắc tính từ lúc thực thi. Nhập số giờ nguyên từ
0 đến 720. Ví dụ, dùng sự kiện **Khi chuyển giai đoạn bán hàng**, chọn giai
đoạn đích **Đã thắng**, rồi tạo lời nhắc bàn giao sau 24 giờ.

## Nhật ký và lời nhắc

- **Nhật ký** hiển thị lần chờ, hoàn tất, bỏ qua hoặc thất bại, kèm phiên bản
  quy tắc đã lưu, hồ sơ và số lần thử. Lỗi thực thi có thể được xử lý lại tự
  động tối đa ba lần tính cả lần đầu. Sau khi xử lý nguyên nhân, quản trị viên
  có thể chọn **Chạy lại** trên lần thất bại nếu quy tắc đang bật. Lần chạy
  lại dùng các hành động đã lưu với lần thực thi đó.
- Khi tắt quy tắc, những lượt còn trong hàng chờ được đánh dấu bỏ qua. Một lượt
  thủ công có điều kiện chưa khớp cũng xuất hiện trong nhật ký với trạng thái
  bỏ qua. Việc bật quy tắc bắt đầu nhận các sự kiện mới.
- **Lời nhắc** có bộ lọc đang mở, đến hạn và đã hoàn tất. Thành viên workspace
  có thể xem. MEMBER, ADMIN và OWNER có thể đánh dấu hoàn tất. Khi lời nhắc
  đến hạn, thông báo được gửi theo [tùy chọn nhận](notification-center.md).

## Lưu trữ và xử lý

Migration `20261128130000_workflow_automation` thêm các bảng
`workflow_rules`, `workflow_runs` và `workflow_reminders` vào PostgreSQL.
API kiểm tra quyền workspace, lưu phiên bản cấu hình khi xếp hàng và dùng khóa
sự kiện để mỗi quy tắc chỉ xử lý một lần trên cùng sự kiện tự động. Hành động
trong một lượt được ghi cùng giao dịch, nên lỗi giữa chừng hoàn tác các thay
đổi của lượt đó. Khi hồ sơ được gộp, lời nhắc chuyển sang hồ sơ chính và
nhật ký vẫn giữ liên kết với hồ sơ phát sinh ban đầu.
