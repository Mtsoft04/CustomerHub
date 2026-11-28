# Gộp hồ sơ khách hàng

1. Mở hồ sơ muốn giữ làm bản chính rồi chọn **Kiểm tra trùng**.
2. Chọn **So sánh** ở một ứng viên hoặc nhập mã hồ sơ nguồn.
3. Kiểm tra hai hồ sơ, số bản ghi liên quan và chọn những trường dùng giá trị nguồn.
4. Xác nhận gộp. Hồ sơ nguồn được lưu trữ và bản chính giữ mã định danh hiện có.

Giao dịch chuyển liên hệ, tương tác, ghi chú, công việc và tệp. Liên kết contact
của công việc và tương tác được giữ. Nhóm và thẻ được hợp nhất. Nguồn và giá trị
tùy chỉnh xung đột giữ lựa chọn hiện tại của bản chính. Bản chính chưa có owner
có thể nhận owner đang hoạt động của bản nguồn. Nếu cả hai có liên hệ chính,
liên hệ chính của bản chính được giữ.

API `POST /customer-data/merge/preview` và `POST /customer-data/merge/execute`
dùng hai customer ID trong một workspace. Execute kiểm tra version, quyền và trạng
thái, lưu provenance và audit trên cả hai hồ sơ. Lặp lại đúng cặp đã gộp trả kết
quả lưu trước. Audit lịch sử giữ định danh gốc. Phase này chưa có chức năng đảo gộp.
