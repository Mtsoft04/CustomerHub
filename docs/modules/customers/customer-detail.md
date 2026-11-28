# Hồ sơ khách hàng

Mở hồ sơ từ tên trong danh sách. Đầu trang hiển thị tên, mã, trạng thái,
thông tin liên hệ, địa chỉ, người phụ trách, nhóm, nguồn, thẻ và liên hệ chính.
Tab **Tổng quan** hiển thị tương tác và ghi chú gần đây, công việc đang mở và
các trường tùy chỉnh đầu tiên. Tab **Doanh nghiệp** có tên pháp lý, tên giao dịch,
số đăng ký, ngành, quy mô, địa chỉ lập hóa đơn và vùng địa lý.

Dùng **Chỉnh sửa** để cập nhật dữ liệu. Biểu mẫu báo trường sai, ghi nhận thay đổi
chưa lưu và cảnh báo trùng trước khi gửi. Thông báo xung đột khi mã đã dùng hoặc
phiên khác đã thay đổi hồ sơ. Các tab còn lại được tải theo tác vụ. OWNER và ADMIN
xem nhật ký thay đổi và sử dụng chức năng gộp.

API `GET|PATCH|DELETE /api/v1/workspaces/:workspaceId/customers/:customerId`.
GET `/:customerId/overview` trả tổng quan rút gọn. URL hỗ trợ `?tab=`.
