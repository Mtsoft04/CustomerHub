# Phân tích và báo cáo khách hàng

Trong CustomerHub, mở workspace rồi chọn **Phân tích**. Tổng quan đọc từ
PostgreSQL. Chọn ngày bắt đầu, ngày kết thúc, gom theo ngày, tuần hoặc tháng,
và lọc theo trạng thái, loại khách hàng, tỉnh/thành, nhóm hoặc nguồn. Mặc định
là 30 ngày, gồm hôm nay theo giờ Việt Nam. Tuần bắt đầu vào thứ Hai.
Mỗi báo cáo nhận tối đa 366 ngày, tính cả hai đầu.

| Chỉ số | Cách tính |
| --- | --- |
| Tổng, đang hoạt động, tiềm năng và có người phụ trách | Hồ sơ hiện có khớp bộ lọc, theo trạng thái và phân công hiện tại |
| Khách hàng mới theo thời gian | Hồ sơ hiện có được tạo trong kỳ. Biểu đồ giữ các ngày, tuần hoặc tháng có 0 hồ sơ |
| Nguồn, tỉnh/thành, nhóm và trạng thái | Giá trị hiện tại của các hồ sơ tạo trong kỳ. Mục thiếu dữ liệu được gom riêng. Một hồ sơ có thể đóng góp cho nhiều nhóm |
| Hoạt động nhân viên | Hồ sơ đang phụ trách, tương tác trong kỳ theo người ghi và công việc hoàn tất trong kỳ theo người đang được giao |

Hồ sơ đã xóa mềm hoặc đã gộp vào hồ sơ khác được loại khỏi số liệu. Các phân bổ
dùng trường hiện tại, vì vậy thay đổi trạng thái, nguồn hoặc nhóm có thể làm
thay đổi báo cáo của kỳ cũ. Bảng nhân viên hiển thị số liệu công việc, tương tác
và phân công từ các bản ghi hiện có.

- Chọn **Tùy chỉnh** để ẩn hoặc hiện các mục. Giao diện lưu lựa chọn trong
  trình duyệt theo tài khoản và workspace. Bộ lọc có thể chia sẻ qua URL
  và người mở cần có quyền vào workspace.
- Chọn **Mở báo cáo** hoặc **Xem báo cáo** từ một mục để đổi chiều phân tích,
  xem bảng phân trang và tải CSV hoặc XLSX. Tệp xuất lấy toàn bộ bảng tổng hợp
  theo bộ lọc, gồm mốc ngày của báo cáo. Lần xuất tạo một sự kiện audit.
- Tất cả vai trò trong workspace xem được tổng hợp. **OWNER** và **ADMIN**
  có thể xem hoạt động theo từng người và xuất tệp.

## API và kiểm thử

Swagger local ở `http://127.0.0.1:3000/docs`. Các endpoint cần Bearer session.

| Endpoint | Mục đích |
| --- | --- |
| `GET /api/v1/workspaces/:workspaceId/analytics` | Tổng quan, biểu đồ, phân bổ và hoạt động nhân viên theo quyền |
| `GET /api/v1/workspaces/:workspaceId/analytics/report` | Bảng động qua tham số `dimension` |
| `GET /api/v1/workspaces/:workspaceId/analytics/export` | Tải `format=csv` hoặc `format=xlsx` |

Phase 8 dùng schema đã có. Có thể chạy lại API với
`node scripts/customerhub-test-db.mjs` và kiểm thử web bằng
`node scripts/customerhub-browser-test.mjs` khi web đang chạy. Kiểm thử ghi
dùng database riêng và rollback dữ liệu fixture.
