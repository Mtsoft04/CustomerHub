# Kiểm tra hồ sơ trùng

Khi thêm hoặc sửa hồ sơ, ứng dụng kiểm tra tên, tên pháp lý, email, số điện thoại
và mã số thuế cùng workspace. Người dùng được cảnh báo và có thể xác nhận giữ
hai hồ sơ riêng. Trùng email, số điện thoại hay mã số thuế báo khả năng cao.
Tên đã chuẩn hóa tiếng Việt khớp chính xác được đưa vào nhóm cần xem lại.

Mở **Kiểm tra trùng** trong hồ sơ để xem ứng viên và lý do. ADMIN và OWNER
có thể so sánh với ứng viên hoặc tìm chính xác theo mã hồ sơ nguồn.
API `POST /customer-data/duplicates` có thể nhận `excludeId` khi sửa.
