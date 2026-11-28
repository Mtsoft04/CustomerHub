# Customer 360°

Trong **Khách hàng**, mở một hồ sơ rồi chọn tab **Customer 360°**. Trang hiển
thị đầu mối liên hệ, phân khúc, tình trạng chăm sóc, quan hệ, nguồn dữ liệu và
dòng thời gian. Tên, người phụ trách, nhóm và thông tin chính của hồ sơ vẫn ở
đầu trang.

## Dòng thời gian và quan hệ

Dòng thời gian sắp từ mới đến cũ và hỗ trợ lọc theo loại. Dữ liệu gồm tương
tác đã ghi, ghi chú, công việc, sự kiện gộp hồ sơ và giao dịch đã đồng bộ nếu
có quyền xem. Các công việc đang ở trạng thái hoàn tất hiện thêm mốc hoàn tất.
Bản ghi đã xóa mềm bị ẩn. Sự kiện gộp giữ tên và mã của hồ sơ nguồn.

MEMBER, ADMIN và OWNER có thể thêm hoặc gỡ quan hệ trong cùng workspace.
**Có liên hệ** và **Đối tác** hiển thị hai chiều. **Giới thiệu khách hàng khác**
có chiều đi và đến. Gỡ quan hệ ẩn liên kết trên cả hai hồ sơ và có thể khôi
phục bằng cách thêm lại đúng quan hệ. Khi gộp, liên kết và định danh ngoài được
chuyển sang hồ sơ chính trong cùng giao dịch. Quan hệ trùng được hợp nhất.
Quan hệ giữa chính hai hồ sơ đang gộp được lưu dưới dạng đã gỡ.

## Phân khúc tự động

| Phân khúc | Điều kiện |
| --- | --- |
| Khách hàng mới | Tạo trong 30 ngày qua |
| Có tương tác gần đây | Có tương tác đã diễn ra trong 30 ngày qua |
| Cần chăm sóc | Có công việc đang mở đã quá hạn, hoặc hồ sơ trên 30 ngày và thiếu tương tác trong 30 ngày qua |
| Chưa phân công | Hồ sơ chưa có người phụ trách |

Một hồ sơ có thể thuộc nhiều phân khúc. Bấm tên phân khúc để mở danh sách đã
lọc, hoặc chọn **Phân khúc** trong bộ lọc nâng cao. Bộ lọc áp dụng cả khi lưu
chế độ xem và xuất danh sách. Các mốc tính theo 30 × 24 giờ tại lúc truy vấn.

## Điểm sức khỏe

Điểm phản ánh tín hiệu chăm sóc trong CustomerHub. Mỗi hồ sơ cần ít nhất một
tương tác đã diễn ra hoặc một công việc đang mở để có điểm.

| Yếu tố | Điểm tối đa | Cách tính |
| --- | ---: | --- |
| Tương tác | 40 | 40 nếu trong 30 ngày qua, 20 nếu trong 90 ngày qua, 0 cho các trường hợp còn lại |
| Công việc quá hạn | 30 | Trừ 10 cho mỗi việc đang mở đã quá hạn, tối thiểu 0 |
| Người phụ trách | 15 | Có phân công được 15 điểm |
| Kênh liên hệ | 15 | Có email hoặc điện thoại trên hồ sơ hoặc một liên hệ đang dùng được 15 điểm |

Mức **Chăm sóc tốt** từ 75 điểm. Mức **Cần theo dõi** từ 50 đến 74 điểm.
Mức **Cần ưu tiên** dưới 50 điểm. Điểm được tính lại khi mở hồ sơ.

## Nguồn giao dịch bên ngoài

OWNER và ADMIN xem tên nguồn, ngày đồng bộ gần nhất, mã giao dịch nguồn,
số tiền và đơn vị tiền gốc khi dữ liệu đã được nạp. Hệ thống phân biệt
hồ sơ chưa có nguồn với hồ sơ đã liên kết nhưng chưa có giao dịch. Phase 9
đọc bảng định danh nguồn và giao dịch đã lưu. Kết nối dịch vụ, ánh xạ và chạy
đồng bộ ở [Trung tâm tích hợp](integration-center.md). Kiểm thử giao dịch Phase 9 dùng dữ liệu riêng trên
database test.

## API và migration

API scope theo workspace và hồ sơ tại
`/api/v1/workspaces/:workspaceId/customers/:customerId/360`. Dùng `GET` để
đọc tổng hợp, `GET /timeline` để lọc và phân trang sự kiện,
`GET|POST /relationships` để xem hoặc thêm, và
`DELETE /relationships/:relationshipId` để gỡ. Swagger local tại
`http://127.0.0.1:3000/docs`.

Migration `20261128100000_customer_360` thêm ba bảng và khóa ngoại ghép,
không backfill. Khi cần quay lại phiên bản API trước, giữ nguyên schema và
tạm dừng thao tác gộp hồ sơ cho đến khi chạy lại API có hỗ trợ chuyển liên
kết 360°. Khi đưa vào môi trường staging hoặc production, xác minh backup và
thời gian khóa trên đúng kích thước dữ liệu trước khi triển khai.
