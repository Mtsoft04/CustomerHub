# Tệp đính kèm

Tab **Tệp đính kèm** nhận PDF, PNG, JPEG và WebP. Mặc định tối đa 20 MiB, có thể
đổi bằng `CUSTOMER_UPLOAD_MAX_BYTES` nếu được môi trường hỗ trợ. Backend xác minh
phần đầu định dạng, lưu bytes với khóa UUID trong thư mục riêng và tải xuống
qua endpoint có xác thực. Tệp xóa mềm bị ẩn và bytes còn được lưu phục vụ chính sách
lưu giữ. Tệp đính kèm cần sao lưu cùng PostgreSQL.

API `/customers/:customerId/attachments`, tải xuống qua
`GET /:recordId/download`. Upload bị khóa trong cấu hình production hiện tại.
Trước khi bật, cần bộ quét mã độc, lưu trữ private phù hợp deployment, giám sát
dung lượng và chính sách retention. [Hướng dẫn backend](../../development/backend-setup.md)
