# Sales Pipeline

Trong CustomerHub, mở workspace rồi chọn **Bán hàng**. Pipeline lưu cơ hội,
giá trị dự kiến, ngày dự kiến chốt và lịch sử chuyển giai đoạn trong PostgreSQL.

## Tiềm năng và cơ hội

- Mở **Tiềm năng** để xem hồ sơ có trạng thái **Tiềm năng** trong CRM.
  Dùng **Tạo cơ hội** trên hồ sơ hoặc **Thêm cơ hội** từ bảng. Có thể tạo nhiều
  cơ hội cho một khách hàng. Trạng thái CRM và giai đoạn cơ hội được cập nhật riêng.
- Cơ hội mới bắt đầu ở một giai đoạn mở. Nhập giá trị bằng dấu chấm cho phần
  thập phân, mã tiền tệ ba chữ cái và ngày dự kiến chốt nếu đã biết.
- Bảng Kanban có **Đánh giá**, **Đề xuất**, **Đàm phán**, **Đã thắng** và
  **Đã mất**. Kéo thả hoặc dùng nút **Chuyển** để chọn giai đoạn mới rồi lưu.
  Nút **Lịch sử** trên thẻ mở các lần chuyển gần nhất.
- OWNER và ADMIN có thể thêm giai đoạn mở, đổi tên và chỉnh xác suất dự báo.
  Giai đoạn thắng và mất giữ xác suất tương ứng 100% và 0%.
- VIEWER được xem. MEMBER, ADMIN và OWNER được tạo, sửa và chuyển cơ hội trong
  workspace. Nếu hai phiên cập nhật đồng thời, phiên dùng bản cũ phải tải lại.
- Mục **Cơ hội bán hàng** trong Customer 360° mở bảng đã lọc theo hồ sơ.
  Gộp khách hàng chuyển cơ hội sang hồ sơ chính và giữ lịch sử giai đoạn.
  Xóa mềm hồ sơ ẩn cơ hội của hồ sơ đó cho tới khi khôi phục.

## Dự báo và tỷ lệ chốt

Kỳ mặc định là tháng hiện tại theo giờ Việt Nam. Chọn hai mốc ngày, tối đa
366 ngày tính cả hai đầu. Các chỉ số dùng giá trị và giai đoạn hiện tại của
cơ hội, cùng mốc đóng mới nhất trong lịch sử.

| Chỉ số | Cách tính |
| --- | --- |
| Giá trị đang mở trong kỳ | Tổng giá trị cơ hội mở có ngày dự kiến chốt trong kỳ |
| Dự báo theo xác suất | Tổng từng giá trị đang mở nhân xác suất giai đoạn hiện tại |
| Giá trị đã thắng trong kỳ | Tổng cơ hội hiện đang thắng, có lần chuyển vào giai đoạn thắng gần nhất trong kỳ |
| Tỷ lệ chốt | Số cơ hội đang thắng / tổng số đang thắng và mất có mốc đóng gần nhất trong kỳ |

Giá trị được tính riêng theo đồng tiền. Cơ hội mở thiếu ngày được liệt kê
riêng. Cơ hội mở lại rời khỏi mẫu số cho đến khi chốt lại. Thay đổi giá trị
hoặc giai đoạn có thể cập nhật số liệu kỳ cũ. Đây là dự báo theo pipeline và
giá trị hợp đồng ghi nhận trên cơ hội.

## API và cơ sở dữ liệu

Các route nằm dưới `/api/v1/workspaces/:workspaceId/sales`. Swagger local
tại `http://127.0.0.1:3000/docs`.

- `GET /board`, `GET /opportunities` và `GET /forecast` hỗ trợ lọc theo khách hàng.
- `POST /opportunities`, `PATCH /opportunities/:opportunityId` và
  `PATCH /opportunities/:opportunityId/stage` ghi dữ liệu theo quyền workspace.
- `GET /opportunities/:opportunityId/history` trả lịch sử phân trang.
- `POST /stages` và `PATCH /stages/:stageKey` dành cho quản trị viên.

Migration `20261128120000_sales_pipeline` thêm bảng giai đoạn, cơ hội và
lịch sử. Giai đoạn mặc định được lưu khi workspace tạo cơ hội hoặc cấu hình
giai đoạn lần đầu. Nếu quay lại API trước, giữ schema và tạm dừng gộp hồ sơ
cho tới khi API hỗ trợ chuyển cơ hội được khôi phục.
