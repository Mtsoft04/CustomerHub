# Audit log

Các thao tác ghi khách hàng, liên hệ, tương tác, ghi chú, công việc, tệp và cài đặt
phân loại có audit trong cùng giao dịch. Import, export và merge có audit theo lô
hoặc hồ sơ. Sự kiện có actor, workspace, request ID do server tạo, thao tác, loại
bản ghi, ID, danh sách trường và thời điểm. Giá trị văn bản và dữ liệu khách hàng
được che trừ trường thuộc danh sách an toàn. Khóa lưu trữ và nội dung tệp không
xuất hiện trong lịch sử. Không backfill sự kiện trước migration audit.

Audit của khách hàng có thể xem bởi ADMIN hoặc OWNER. Lọc theo thao tác và phân
trang tại `GET /api/v1/workspaces/:workspaceId/customers/:customerId/audit`.
Audit của hồ sơ đã xóa vẫn đọc được qua API. Sự kiện cấp workspace của import,
export và cấu hình được lưu riêng với customer ID trống.

Trigger PostgreSQL từ chối UPDATE, DELETE và TRUNCATE trên audit. Triển khai
production cần role ứng dụng riêng với chủ schema, retention và sao lưu đã cấu hình.
