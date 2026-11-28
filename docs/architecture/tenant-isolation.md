# Cô lập workspace

Workspace Context kết hợp định danh user từ Bearer session, UUID workspace trên URL
và membership có user `ACTIVE`. Mỗi endpoint phải khai báo quyền qua
`RequirePermission`. Guard mặc định từ chối. Quyền cấp workspace và quyền trên bản ghi
được kiểm tra cùng lúc với truy vấn. Các lệnh quản lý có bước kiểm tra tenant
bên trong giao dịch.

Các endpoint lồng nhau ràng buộc theo customer ID, quan hệ cha và workspace.
Trường tùy chỉnh, phân loại, phân công, gộp và liên hệ với task cũng được hỗ trợ bằng
khóa ngoại ghép hoặc quan hệ customer trong PostgreSQL. Endpoint trả 404 khi
tài nguyên hoặc quyền trong workspace không khả dụng, 401 khi thiếu phiên hợp lệ.
ID có định dạng sai trả 400. Database phục vụ cùng một schema với tenant scope ở
tầng ứng dụng và các khóa ngoại.

Khóa cache React Query chứa workspace hoặc đường dẫn có workspace. Cache tạo
mới cho mỗi phiên đăng nhập. Bộ lọc lưu trong DB có khóa user và workspace.
Cài đặt hiển thị cột lưu riêng theo user và workspace trên trình duyệt.

[Ma trận quyền](../security/permission-matrix.md) · [Kiểm thử](../testing/customer-management-testing.md)
