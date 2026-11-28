# Kiến trúc PostgreSQL

PostgreSQL 18 chạy trên Docker Desktop với dịch vụ `postgres` và volume
`customerhub_postgres_data`. Prisma schema là khai báo mô hình. Migration
SQL lưu trong repository là lịch sử thay đổi database.

Organization nhóm các workspace. Workspace sở hữu khách hàng và danh sách
thành viên. User là hồ sơ toàn hệ thống và có thể tham gia nhiều workspace.
Contact thuộc workspace thông qua customer. Các quan hệ dùng khóa ngoại
UUID và `ON DELETE RESTRICT` để buộc luồng nghiệp vụ xử lý bản ghi con trước
khi xóa vật lý.

## Cách ly tenant cho API workspace và nghiệp vụ

1. Xác thực danh tính trên máy chủ và xác định workspace từ request.
2. Kiểm tra membership bằng cả `user_id` và `workspace_id`, kiểm tra trạng
   thái tài khoản và ánh xạ role tới quyền cụ thể.
3. Ràng buộc truy vấn đọc và ghi customer theo workspace đã được ủy quyền.
   Khi truy cập contact, lọc thêm qua workspace của customer. Kiểm tra này
   áp dụng cả khi truy cập theo UUID, tìm kiếm, xuất dữ liệu hoặc tải theo lô.
4. Lọc `deleted_at IS NULL` với các luồng thông thường. Contact chỉ được xem
   khi cả contact và customer đang hiển thị.
5. Kiểm thử người dùng không có membership, thiếu quyền và thử truy cập ID
   thuộc workspace khác. Đánh giá PostgreSQL Row-Level Security làm lớp
   bảo vệ bổ sung, có role và tenant context theo giao dịch nếu áp dụng.

API workspace đã kiểm tra danh tính, membership và role trong truy vấn.
API khách hàng và liên hệ cũng lọc theo phạm vi workspace và trạng thái xóa mềm. Khi triển khai, cấp tài khoản runtime quyền vừa
đủ và tách tài khoản chạy DDL khỏi tài khoản ứng dụng. Cấu hình kiểm tra TLS
phù hợp với kết nối ngoài máy phát triển.

Xem [sơ đồ quan hệ](../database/erd.md) và [quy trình migration](../database/migrations.md).
