# Phase 16 — Đánh giá sẵn sàng phát hành CustomerHub

**Kết luận lúc mở Phase 16 là NO-GO cho môi trường đích.** Baseline Phase 15
chạy local, nhưng các cổng bắt buộc về phân quyền tổng hợp, artifact phát
hành, khôi phục và vận hành chưa cùng được xác minh. Xem
[tiến độ](production-readiness-progress.md) cho kết quả sau thay đổi.

Ngày kiểm tra 28/11/2026 theo giờ Việt Nam. Bốn tài liệu Phase 16 được yêu cầu
chưa tồn tại trong checkout, thư mục dự án lân cận đã kiểm tra hoặc lịch sử
Git của docs/production. Git HEAD lúc bắt đầu là 0064fb3. Checkout đã có
thay đổi staged, unstaged và untracked, trong đó có API, migration, tài
liệu và script. Mốc gần nhất có bằng chứng là **Phase 15 local**, với log
32/32 ca API và Chromium desktop/mobile. Chưa có bằng chứng mốc Phase 16
nào hoàn thành trước phiên này.

| Hạng mục | Bằng chứng và rủi ro lúc mở Phase 16 |
| --- | --- |
| Xác thực và phiên | AuthService dùng scrypt, hash token, thu hồi phiên và bắt buộc đổi mật khẩu tạm. Login giới hạn theo IP trên một tiến trình. Xác minh MFA cho tài khoản đặc quyền và secret store đích vẫn mở. |
| Phân quyền và workspace | WorkspaceContextGuard kiểm tra membership và chính sách. Customer360Service và CustomersService có nhánh tổng hợp chưa áp dụng tất cả quyền phụ thuộc. Ca fixture VIEWER bị tắt quyền kiểm tra các đường đọc hợp lệ. |
| Bí mật và API | Git bỏ qua .env. Kiểm tra metadata cho thấy tệp gốc local có quyền 0644, tệp API 0600. App đọc cấu hình server. Chưa có bằng chứng khóa môi trường đích, SCA hoặc SBOM đã duyệt. |
| Web, image và HTTPS | Compose ban đầu chỉ chạy PostgreSQL bind loopback. Không có artifact Docker API/web, ingress TLS/CSP hoặc CI. Phase 16 bổ sung gói riêng và giữ nguyên Compose dev. |
| Backend và hiệu năng | API có readiness PostgreSQL và timeout truy vấn. Các worker có trạng thái, lease hoặc chống lặp. Tải đồng thời, upload lớn, phục hồi failover và SLO đích chưa được đo. |
| PostgreSQL và migration | Có 19 migration từ khởi tạo đến Phase 15. Giữ nguyên checksum các migration. Tách role schema và runtime, rồi kiểm tra schema staging, thời gian lock và quyền thực tế. |
| Backup và tệp | Runbook cũ minh họa pg_dump. Tệp đính kèm ở kho riêng, tải qua API có quyền. Chưa có diễn tập đồng bộ database và volume, chính sách offsite hoặc RPO/RTO được duyệt. |
| Logging, giám sát và cảnh báo | Có log Nest và endpoint health. Thiếu correlation từ ingress, probe backup và bằng chứng cảnh báo đến người trực. |
| Kiểm thử | Có API và Chromium dùng fixture. Chạy lại bộ hồi quy trên PostgreSQL mới, tách benchmark local khỏi kiểm thử tải đích. |
| Triển khai và rollback | Thiếu nguồn artifact xác định, quy trình sau rollout và bản chạy lùi đã thử. Cần digest từ CI và diễn tập trên staging có schema tương ứng. |
| Quản trị dữ liệu | Có thời hạn cho nhật ký bảo mật workspace và thông báo đã đọc. Chính sách cho hồ sơ, tệp, nhật ký cá nhân, backup và dữ liệu gửi nhà cung cấp còn cần quyết định. |

Mã ảnh hưởng, cách kiểm tra an toàn và biện pháp còn lại nằm trong
[sổ rủi ro](risk-register.md). Cổng bắt buộc chưa đạt luôn chặn go-live.
