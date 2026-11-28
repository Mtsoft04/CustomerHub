# Quyền quản lý khách hàng

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Xem hồ sơ, liên hệ, tương tác, ghi chú, công việc, tệp và phân loại | Có | Có | Có |
| Tìm hồ sơ trùng, quản lý bộ lọc cá nhân | Có | Có | Có |
| Thêm và sửa khách hàng, liên hệ, giá trị tùy chỉnh | | Có | Có |
| Thêm tương tác, ghi chú, công việc hoặc tải tệp lên ở local | | Có | Có |
| Sửa tương tác hoặc ghi chú | | Của mình | Có |
| Sửa công việc | | Việc tạo hoặc được giao | Có |
| Xóa mềm, khôi phục khách hàng hoặc liên hệ | | | Có |
| Xóa mềm tương tác, ghi chú, công việc và tệp | | | Có |
| Gán phân loại và owner, cập nhật hàng loạt | | | Có |
| Quản lý định nghĩa trường, nhóm, nguồn và thẻ | | | Có |
| Nhập, xuất và gộp hồ sơ | | | Có |
| Đọc audit khách hàng | | | Có |

Quyền được kiểm tra qua membership đang hoạt động trong workspace và qua scope của
truy vấn bản ghi. [Cô lập workspace](../architecture/tenant-isolation.md)

## Phân tích và báo cáo

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Xem phân tích tổng hợp và báo cáo theo chiều dữ liệu | Có | Có | Có |
| Xem số liệu theo từng nhân viên | | | Có |
| Tải báo cáo CSV hoặc XLSX | | | Có |


## Customer 360°

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Xem hồ sơ, phân khúc, điểm sức khỏe, quan hệ và dòng thời gian nội bộ | Có | Có | Có |
| Thêm hoặc gỡ quan hệ trong workspace | | Có | Có |
| Xem nguồn đồng bộ và giao dịch đã lưu | | | Có |


## Trung tâm tích hợp

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Quản lý nguồn, ánh xạ, chạy và xem nhật ký đồng bộ | | | Có |
| Xử lý xung đột và xoay token webhook | | | Có |

Hệ thống nguồn gửi webhook bằng token riêng của nguồn. Token này chỉ nhận
dữ liệu cho nguồn tương ứng và không truy cập các chức năng quản trị.


## Sales Pipeline

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Xem bảng, giá trị cơ hội, lịch sử và dự báo | Có | Có | Có |
| Tạo, sửa và chuyển giai đoạn cơ hội | | Có | Có |
| Thêm, đổi tên và chỉnh xác suất giai đoạn | | | Có |


## Tự động hóa

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Xem lời nhắc chăm sóc trong workspace | Có | Có | Có |
| Hoàn tất lời nhắc | | Có | Có |
| Cấu hình, bật, tắt hoặc chạy thủ công quy tắc | | | Có |
| Xem nhật ký và chạy lại lượt thất bại | | | Có |

## Trung tâm thông báo

| Thao tác | VIEWER | MEMBER | ADMIN / OWNER |
| --- | --- | --- | --- |
| Đọc và đánh dấu thông báo | Của mình | Của mình | Của mình |
| Cập nhật tùy chọn theo kênh | Của mình | Của mình | Của mình |

Tài khoản đang hoạt động chỉ thấy thông báo của membership của mình.
Luồng thời gian thực kiểm tra lại phiên trước khi gửi trạng thái mới.

## Quản trị

| Thao tác | VIEWER / MEMBER | ADMIN | OWNER |
| --- | --- | --- | --- |
| Xem hoặc thu hồi phiên, đổi mật khẩu, xem nhật ký tài khoản | Của mình | Của mình | Của mình |
| Xem thành viên, cấu hình, quyền và nhật ký bảo mật workspace | | Có | Có |
| Quản lý thành viên, cấu hình, quyền và API key | | | Có |
| Sửa tổ chức hoặc thêm workspace vào tổ chức | | | Khi sở hữu mọi workspace của tổ chức |

Owner có thể giới hạn các quyền mặc định của ADMIN, MEMBER và VIEWER theo
workspace. Kiểm tra quyền diễn ra ở API và khi tác vụ workflow thực thi.

## Trợ lý AI

Trợ lý chỉ gọi công cụ đọc. OWNER có thể giới hạn quyền `assistant.use` theo
vai trò. Các công cụ kế thừa quyền khách hàng, tương tác, công việc và báo cáo.
Quyền hiệu suất nhân viên và xuất báo cáo tiếp tục được kiểm tra riêng. OWNER
có thể cho phép lựa chọn OpenAI trong workspace, còn người dùng chọn gửi
từng câu hỏi.
