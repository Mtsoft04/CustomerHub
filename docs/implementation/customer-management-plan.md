# Kế hoạch Phase 7

| Milestone | Phạm vi | Phụ thuộc và cổng kiểm chứng |
| --- | --- | --- |
| 0 | Audit repo, môi trường, schema và luồng đang chạy | Ghi baseline và giữ thay đổi hiện có |
| 1 | Workspace Context, permission, audit bất biến | Kiểm thử hai tenant và giao dịch audit |
| 2 | Migrations bổ sung theo lát cắt | Rà soát SQL, chạy test DB và kiểm tra drift trước local |
| 3 | Danh sách nâng cao, sửa có kiểm tra version, thùng rác và bulk | Kiểm tra phạm vi tất cả ID, bảo toàn quan hệ |
| 4 | Detail, liên hệ, tương tác, ghi chú, việc, tệp, audit | Chỉ tải tab đang mở. Tệp private và kiểm tra nội dung |
| 5 | Nhóm, nguồn, thẻ, owner, custom fields | Xác thực quan hệ tenant trước khi mở lọc và gán hàng loạt |
| 6 | Nhập/xuất CSV/XLSX, phát hiện trùng, hợp nhất | Kiểm tra file/row, công thức, giao dịch, đồng thời và provenance |
| 7 | Hiệu năng, responsive, dark mode, khả năng truy cập, QA | Dataset hư cấu 10.000 dòng trong DB test. Báo số đo thật |

Các thay đổi schema ưu tiên cột tùy chọn hoặc default và bảng mới.
Migration giữ lịch sử. Tiếp tục dùng NestJS, Prisma, API lồng workspace
và cache TanStack Query. Auth dùng Bearer trong bộ nhớ và kiểm tra role
trên database. Quyền trong UI phục vụ điều hướng. Truy vấn và ghi dữ liệu
vẫn kiểm tra membership và workspace phía server.

Rủi ro cần kiểm tra gồm ID chéo tenant, thay đổi role đồng thời, PII trong
audit, ghi đè phiên bản, lỗi đọc tệp và dữ liệu spreadsheet nguy hiểm.
Kiểm thử dữ liệu nghiệp vụ chỉ chạy trên database test biệt lập.
