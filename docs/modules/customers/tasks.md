# Công việc

Tab **Công việc** hỗ trợ công việc có tiêu đề, mô tả, ưu tiên, trạng thái, hạn xử
lý, người phụ trách và liên hệ cùng khách hàng. Có thể xem việc quá hạn, lọc
trạng thái, hoàn thành hoặc mở lại. MEMBER cập nhật việc mình tạo hoặc được giao.
ADMIN và OWNER có thể phân công cho thành viên đang hoạt động và xóa mềm công việc.

API `/customers/:customerId/tasks`, `GET /assignees` trả ứng viên theo quyền.
Khi đổi sang hoàn thành, PostgreSQL lưu thời điểm hoàn thành. Mở lại xóa thời điểm đó.
