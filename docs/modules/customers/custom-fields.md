# Trường tùy chỉnh

ADMIN và OWNER cấu hình tên, mã ổn định, mô tả, loại dữ liệu, cờ bắt buộc, giá
trị mặc định, thứ tự, lựa chọn và trạng thái lưu trữ. Có 10 kiểu, gồm văn bản
ngắn, văn bản dài, số, ngày, logic, chọn một, chọn nhiều, email, điện thoại và URL.
Có thể cấu hình cận số hoặc số ký tự tối đa. Trường bắt buộc cần mặc định hợp lệ
để hồ sơ cũ tiếp tục hợp lệ. Kiểu bất biến. Backend từ chối sửa quy tắc làm giá
trị đang lưu không hợp lệ.

Sửa giá trị ở tab **Phân loại**, mục **Trường tùy chỉnh**. Để trống dùng giá trị
mặc định. Trường lưu trữ vẫn giữ giá trị lịch sử. Danh sách lọc khớp giá trị với
các trường đang hoạt động, ngoại trừ kiểu chọn nhiều. Có thể ánh xạ và xuất trường
đang hoạt động bằng định danh cột `custom.<mã>`.

API `/customer-settings/fields` và `/customers/:customerId/custom-fields`.
Xem [lưu trữ JSONB](../../architecture/customer-management-architecture.md).
