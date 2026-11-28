# Lịch sử tương tác

Tab **Lịch sử tương tác** ghi cuộc gọi, email, cuộc họp, tin nhắn, thăm khách hàng,
theo dõi, ghi chú cũ hoặc các loại khác. Mỗi tương tác có tiêu đề, nội dung, thời
điểm và người ghi. Có thể chọn liên hệ cùng hồ sơ và người phụ trách đang hoạt động.
Thời điểm hiển thị theo múi giờ thiết bị. Danh sách sắp theo thời gian giảm dần và
lọc theo loại hoặc khoảng ngày.

Đây là các tương tác do người dùng nhập. Nhật ký thay đổi hệ thống ở tab riêng.
MEMBER có thể sửa tương tác đã ghi và tự nhận phụ trách. ADMIN và OWNER được sửa,
xóa mềm và phân công cho thành viên khác.

API `/customers/:customerId/activities` hỗ trợ `type`, `from`, `to`, `after`.
Mốc `to` là cận trên không bao gồm, phân trang tối đa 25 mục.
