# Nhập và xuất CSV hoặc XLSX

## Nhập

1. Chọn **Nhập tệp** rồi tải mẫu CSV hoặc Excel. Chuẩn bị CSV UTF-8 dấu phẩy
   hoặc XLSX một trang tính. Tối đa 10 MiB, 10.000 dòng dữ liệu, 64 cột.
2. Tải tệp lên và xem trước tối đa 10 dòng. Ghép các cột bắt buộc mã, tên và
   loại. Dùng `COMPANY` hoặc `INDIVIDUAL` ở cột loại.
3. Chọn **Kiểm tra dữ liệu**. Xem dòng lỗi và tải báo cáo đầy đủ nếu cần.
4. Chọn cách xử lý và xác nhận. Theo dõi kết quả hoặc mở lại trong **Lịch sử nhập**.

| Cách xử lý | Hành vi |
| --- | --- |
| CREATE_ONLY | Tạo tất cả nếu toàn bộ dòng hợp lệ và mã hoặc định danh chưa khớp |
| SKIP_DUPLICATES | Bỏ qua dòng lỗi hoặc đã khớp, chỉ tạo những dòng hợp lệ mới |
| UPDATE_MATCHED | Tạo dòng mới và cập nhật dòng khớp duy nhất, cần xác nhận riêng |

Mã, email, số điện thoại và mã số thuế được dùng để khớp. Dòng khớp nhiều hồ sơ
được ghi lỗi. Mã hồ sơ khớp được giữ nguyên. Mỗi mã hoặc định danh bị lặp trong
tệp sẽ được báo theo dòng. Hồ sơ đã xóa hoặc đã gộp bảo lưu mã. Lệnh ghi chạy
trong giao dịch. Job hoàn tất có thể gửi lại và trả về kết quả đã lưu.

Tối đa 30 trường tùy chỉnh đang hoạt động có thể ánh xạ bằng `custom.<mã>`.
Dùng số thập phân, `true` hoặc `false`, ngày dạng `YYYY-MM-DD`, và mảng JSON
cho kiểu chọn nhiều. Ô trống không tạo giá trị đè mặc định và giữ giá trị hiện
có khi cập nhật. XLSX có công thức hoặc nội dung nhúng bị từ chối.

## Xuất

Chọn **Xuất dữ liệu**, sau đó chọn định dạng, cột và phạm vi đã chọn, theo bộ lọc
hoặc toàn bộ hồ sơ đang dùng trong workspace. Có thể xuất tối đa 10.000 hồ sơ và
30 trường tùy chỉnh. Giá trị văn bản có dấu hiệu công thức được thêm dấu nháy
đơn để bảng tính đọc dưới dạng dữ liệu.

API nằm dưới `/api/v1/workspaces/:workspaceId/customer-data`. Dùng `/imports`,
`/imports/:dataId/validate`, `/imports/:dataId/execute`,
`/imports/:dataId/errors`, `/template?format=csv|xlsx` và `POST /export`.
UPLOAD chỉ tạo job xem trước. Khách hàng được ghi sau `execute`.

Công việc chạy đồng bộ trên API. Trước production cần quy định thời hạn giữ file
đã phân tích và report, giới hạn tần suất tải tệp và kiểm tra tải đồng thời.
