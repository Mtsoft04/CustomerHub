# Kiến trúc quản lý khách hàng

React Router mở danh sách và hồ sơ theo workspace. TanStack Query quản lý dữ liệu
server, bao gồm phân trang và hủy yêu cầu tìm kiếm cũ. TanStack Table hiển thị
các trang trả về từ API. React Hook Form và Zod được dùng trong biểu mẫu tạo và sửa
khách hàng. Route khách hàng được tải riêng khỏi phần đăng nhập và danh sách workspace.
Các tab tải dữ liệu khi mở.

NestJS xác thực Bearer session và dựng Workspace Context từ membership đang hoạt
động. Controller kiểm tra quyền, DTO kiểm tra đầu vào, service thực thi nghiệp vụ
qua Prisma. Mọi lệnh ghi nhiều bước chạy trong giao dịch PostgreSQL
`SERIALIZABLE`. Khách hàng có `version` để phát hiện chỉnh sửa đồng thời. UI gửi
version của bản đang mở. API vẫn nhận PATCH thiếu version vì tương thích
các client đã có. Với xung đột, tải lại hồ sơ và kiểm tra thay đổi trước khi lưu.

- Danh sách lồng truy vấn phân loại và người phụ trách, phân trang tại DB.
- Nhóm, nguồn và thẻ dùng một bảng phân loại với `kind`, khóa nghiệp vụ riêng theo workspace.
- Custom field dùng JSONB cho kiểu động, khóa ngoại kép và kiểm tra kiểu trong service.
- PostgreSQL chuẩn hóa tên tiếng Việt và số điện thoại qua cột generated. Không cần extension.
- Tệp đính kèm dùng interface lưu trữ. Môi trường local lưu bytes ngoài webroot và giữ
  metadata trong PostgreSQL. Những lô import lưu dữ liệu đã phân tích trong PostgreSQL.
- Import và gộp sử dụng giao dịch và hồ sơ truy vết, lặp lại thao tác đã hoàn tất trả
  kết quả cũ. Export giới hạn số dòng và dùng cùng công thức lọc với danh sách.

Xem [ERD](customer-management-erd.md), [cô lập workspace](tenant-isolation.md),
[hướng dẫn vận hành](../modules/customers/overview.md) và
[kiểm thử](../testing/customer-management-testing.md).
