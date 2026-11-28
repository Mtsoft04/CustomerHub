# Phase 16 — Kế hoạch thực hiện

| Mốc | Tiêu chí hoàn thành |
| --- | --- |
| M0 · Xác minh baseline | Đối chiếu Git, mã nguồn, Docker, migration và log thực tế. Tách Phase 15 local khỏi trạng thái phát hành. |
| M1 · Đóng lỗi quyền P1 | API chi tiết, tổng quan, 360 và tìm kiếm áp dụng các quyền thành phần. Ca hồi quy kiểm tra cả trước và sau khi giới hạn quyền. |
| M2 · Tạo gói phát hành local | Ba image API, web và migration từ lockfile; TLS và CSP tham chiếu; API chạy non-root với role DB giới hạn; CI chạy kiểm thử và build. |
| M3 · Khôi phục local | Snapshot PostgreSQL và tệp nhất quán khi dừng ghi; khôi phục vào database và volume rỗng; so checksum và xác minh ứng dụng đọc được. |
| M4 · Cổng môi trường đích | Artifact từ commit được duyệt, CI và quét bảo mật, staging upgrade/rollback, TLS và secrets thực, khôi phục offsite theo RPO/RTO, cảnh báo thử, kiểm thử tải và chấp thuận quản trị dữ liệu. |

Ưu tiên P0 rồi P1. Tài nguyên thử nghiệm dùng project và volume Docker
riêng với fixture tổng hợp. Không sửa các migration đã áp dụng. M4 cần
bằng chứng tại môi trường đích và quyền thực hiện riêng.
