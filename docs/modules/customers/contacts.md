# Liên hệ

Tab **Liên hệ** lưu họ tên, chức vụ, phòng ban, email, số điện thoại chính và phụ,
ghi chú và cờ liên hệ chính. Hệ thống cảnh báo khi tên, email hoặc điện thoại
khớp với liên hệ đang dùng trong cùng khách hàng. Có thể xác nhận lưu liên hệ riêng.

Mỗi khách hàng có tối đa một liên hệ chính đang hoạt động. Để đổi liên hệ chính,
bỏ đánh dấu ở liên hệ cũ trước. Khi khôi phục trong **Liên hệ đã xóa**, nếu khách
hàng đã có một liên hệ chính thì bản khôi phục sẽ trở thành liên hệ thường.

API dưới `/customers/:customerId/contacts`, gồm `GET /trash`,
`POST /duplicates` và `POST /:contactId/restore`. Danh sách dùng cursor, tối đa 50 mục.
