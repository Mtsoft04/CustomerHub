# Sổ rủi ro Phase 16

P0 chặn go-live. P1 cần đóng hoặc được người chịu trách nhiệm chấp thuận
trước đợt phát hành tương ứng. P2 và P3 tiếp tục theo dõi.

| Mã | Mức | Bằng chứng và cách kiểm tra | Tác động và xử lý | Trạng thái |
| --- | --- | --- | --- | --- |
| P16-01 | P1 | CustomersService, CustomersController và Customer360Service. Dùng VIEWER bị tắt quyền đọc thành phần trên fixture API. | Tổng quan có thể đọc dữ liệu bị ẩn, tìm kiếm có thể suy ra dữ liệu. Kiểm tra quyền từng nhánh và từng bộ lọc. | Đóng local, bộ API 33/33. Cần ca tương tự trên artifact staging. |
| P16-02 | P0 | HEAD 0064fb3, nhiều thay đổi chưa commit. Compose production, Dockerfile và workflow mới cần chạy từ commit ứng viên. | Không thể đối chiếu source, CI và image đích. Phê duyệt phiên bản, chạy CI, quét image/dependency, giữ SBOM và digest. | Mở cổng đích. |
| P16-03 | P0 | recovery.sh phục hồi fixture gồm lịch sử 19 migration, một khách hàng và một tệp vào database và volume riêng. Lần nạp lại bị chặn. | Cần backup offsite, mã hóa, lịch tự động và diễn tập mất host. Xác nhận RPO/RTO với kích thước thật. | Đã phục hồi và tải tệp qua API local với checksum khớp, mở cổng đích. |
| P16-04 | P0 | Compose production, nginx.conf và runtime-grants.sql. Thiếu endpoint, chứng chỉ, secret store và PostgreSQL đích để xác minh. | Xác minh TLS thực và gia hạn, mạng riêng, firewall, DB TLS, role runtime và schema trên staging. | Mở cổng đích. |
| P16-05 | P0 | Prisma migrate deploy/status đã chạy database cô lập. Chưa có hai bản ứng viên nối tiếp trên staging để thử chạy lùi. | Rollback image có thể không tương thích schema mới. Thử upgrade trên bản sao, đo lock, thử rollback hoặc forward fix. | Local đã chạy lại image trước trên cùng schema. Mở cổng upgrade/rollback đích với schema thay đổi. |
| P16-06 | P1 | customerhub-production-probe.mjs và request ID trong log ingress/API. Chưa có bằng chứng cảnh báo tới người trực. | Nối các chỉ số sức khỏe, backup, DB, volume và worker vào giám sát. Kích hoạt cảnh báo thử và xác nhận người nhận. | Công cụ local có sẵn, tích hợp đích mở. |
| P16-07 | P1 | attachments.service.ts kiểm tra byte đầu tệp, đuôi và quyền. Kho filesystem riêng. | Tệp hợp định dạng vẫn có thể độc hại. Bố trí kiểm dịch/quét, hoặc chỉ mở nguồn tin cậy với chấp thuận rủi ro có thời hạn. | Mở cho công khai. |
| P16-08 | P1 | auth.module.ts giới hạn trong tiến trình. Ingress có giới hạn IP. Chưa xác minh MFA/SSO hoặc throttle phân tán trên topology đích. | Tài khoản đặc quyền cần lớp bảo vệ bổ sung. Dùng IdP/MFA hoặc biện pháp bù được duyệt, rồi thử thu hồi và kịch bản nhiều replica. | Mở cổng bảo mật đích. |
| P16-09 | P1 | RetentionWorker chỉ dọn sự kiện workspace và thông báo đã đọc. OpenAI và Resend là tùy chọn. | Cần chủ dữ liệu, chính sách giữ/xóa, quản lý vòng đời tệp và audit, mã hóa backup, quyết định chia sẻ với nhà cung cấp. | Mở quyết định quản trị. |
| P16-10 | P2 | Browser harness đo tuần tự trên 10.000 hồ sơ giả lập. | Định SLO, thử tải đồng thời, giới hạn pool, upload lớn và failover trên staging. | Đã có benchmark local sơ bộ. |
| P16-11 | P3 | Các cảnh báo lint web có trước và deprecation về query trên cùng một client trong harness. | Theo dõi trước khi nâng major driver, đồng thời xác minh cách dùng pool ở runtime. | Theo dõi. |
| P16-12 | P1 | Prisma migrate diff trên DB đã khôi phục phát hiện lệch tên hai khóa ngoại bảng customer_relationships. Migration 20261128100000 tạo tên số ít. | Schema có thể báo drift hoặc sinh DDL đổi tên không cần thiết. Ánh xạ tên vật lý bằng map trong Prisma, giữ nguyên SQL và checksum lịch sử. | Đóng local. Kết quả chạy lại là No difference detected. |
