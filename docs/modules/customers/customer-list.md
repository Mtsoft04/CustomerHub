# Danh sách và vòng đời khách hàng

Danh sách tìm theo tên, tên doanh nghiệp, mã, email, số điện thoại, mã số thuế và
tên liên hệ. Có thể nhập tiếng Việt có dấu hoặc không dấu. Tìm số điện thoại bỏ qua
khoảng cách và dấu phân tách. Bộ lọc nâng cao hỗ trợ trạng thái, loại, ngành,
nhóm, nguồn, thẻ, người phụ trách, giá trị tùy chỉnh hỗ trợ, ngày tạo, ngày
cập nhật và thiếu thông tin liên hệ. Tìm kiếm và bộ lọc nằm trên URL.
**Bộ lọc đã lưu** lưu tối đa 50 mục riêng cho mỗi tài khoản trong workspace.

Cột tên được cố định khi cuộn ngang ở màn hình lớn. **Cài đặt cột** hỗ trợ ẩn,
hiện, sắp thứ tự và đặt lại cột. Chọn từ 10, 25, 50 hoặc 100 dòng mỗi trang. Có thể sắp theo mã, tên,
trạng thái, thời điểm và người phụ trách.
Các thao tác hàng loạt áp dụng cho các dòng đã chọn trên trang hiện tại.
OWNER hoặc ADMIN có thể đổi trạng thái, thay thế phân loại hoặc người phụ trách,
xóa mềm, và phục hồi hồ sơ trong **Thùng rác**. Mã khách hàng đã xóa vẫn dành
cho hồ sơ cũ. Bản nguồn sau gộp lưu lại để truy vết và không xuất hiện trong
thùng rác khôi phục.

API dưới `/api/v1/workspaces/:workspaceId/customers`. Danh sách hỗ trợ
`page`, `pageSize`, `sort`, `direction` và các bộ lọc ở Swagger.
Client cũ có thể dùng `after` và `nextCursor`. Các route kế cận gồm
`GET /trash`, `POST /bulk` và `POST /:customerId/restore` trong cùng prefix.
