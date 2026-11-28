# Tiến độ Phase 16 — Production Readiness

**Quyết định hiện tại là NO-GO cho môi trường đích.** Cổng phát hành vẫn mở dù
kiểm thử cục bộ đạt. Dữ liệu dùng để xác minh Phase 16 là fixture mới trong
Docker và thao tác kết nối loopback. Docker Compose dev và database đang có dữ
liệu khách hàng được giữ ngoài thử nghiệm. Chưa commit, push, triển khai công
khai hoặc thay đổi DNS.

## Mốc tiếp nối

| Mốc | Trạng thái và bằng chứng |
| --- | --- |
| M0 · Baseline | Đạt. Xác minh mốc gần nhất là Phase 15 local. Đọc file và log thực tế; dựng lại tài liệu Phase 16 bị thiếu. |
| M1 · Quyền và migration | Đạt local. Đóng lỗi phân quyền tổng hợp và sửa hai ánh xạ tên FK của Prisma. Bộ API 33/33. migrate diff trên PostgreSQL khôi phục báo No difference detected. Không sửa migration lịch sử. |
| M2 · Gói phát hành | Đạt local. Ba image build thành công, runtime và migrator có OpenSSL 3.0.22. Migration image áp dụng 19 bước trên DB trống và chạy lại không còn bước chờ. API/web smoke qua HTTPS đạt trước và sau khi quay lại cặp image trước trên cùng schema. Workflow CI đã tạo, chưa chạy trên GitHub. |
| M3 · Khôi phục | Đạt local. Khôi phục database và volume mới, đối chiếu checksum và tải chính xác tệp từ API production mode. Chưa thay thế cổng backup offsite và RPO/RTO đích. |
| M4 · Xác nhận go-live | Chưa đạt. Thiếu artifact từ Git/CI được duyệt, SCA/SBOM được rà soát, staging upgrade/rollback, TLS và DB đích, cảnh báo đến người trực, phục hồi offsite và các phê duyệt bảo mật/dữ liệu. |

## Bằng chứng chạy thực tế

| Kiểm tra | Kết quả |
| --- | --- |
| Prisma deploy/status trên PostgreSQL 18 cô lập | 19 migration trên database test tạo mới qua CLI và trên database trống qua migration image. Lần deploy thứ hai không còn migration chờ. Database dev hiện có 19 hoàn thành, 0 thất bại đang hoạt động theo kiểm tra chỉ đọc. |
| Prisma migrate diff trên database phục hồi | Lần đầu phát hiện hai tên FK bảng quan hệ khác mặc định Prisma. Sau khi ánh xạ lại, chạy lại trả No difference detected. |
| Kiểm thử hồi quy API | 33/33, bao gồm VIEWER mất quyền đọc liên hệ/ghi chú/tương tác/việc, filter phân khúc, CORS và header request ID. |
| Build, lint và Chromium | Web build đạt, API lint đạt, web lint có 14 cảnh báo có trước. Chromium desktop 1440×900 và mobile 390×844 đạt. |
| Benchmark tuần tự 10.000 hồ sơ giả | 12 lần gọi mỗi truy vấn. Trang đầu trung vị/tối đa 21,0/29,1 ms; trang cuối 23,5/33,4 ms; lọc trạng thái 15,3/18,8 ms; tìm tên bỏ dấu 69,1/77,2 ms. Đây là phép đo local, chưa có tải đồng thời hay SLO đích. |
| Backup/restore | 19 migration, 1 hồ sơ fixture, 1 metadata tệp. SHA-256 của tệp nguồn và phục hồi khớp, sau đó HTTP tải tệp từ volume phục hồi cho cùng hash. pg_restore và nạp volume mất khoảng 1 giây trên bộ dữ liệu nhỏ; chưa đo RTO tại đích. Công cụ từ chối nạp lại vào DB đã có bảng. |
| DB role | has_schema_privilege CREATE, quyền SELECT trên bảng Prisma migration và DELETE audit đều false. SELECT customers true. API production mode dùng role giới hạn đã đăng nhập và tải được tệp fixture. |
| Docker và HTTPS | Chỉ mở 127.0.0.1:8444. UID API là 1000, Nginx là 101. Probe TLS với CA thử nghiệm trả HTTP 200. Đã thử login, thu hồi phiên, SPA deep link, CSP nonce, theme, SSE và checksum tệp. API/web có filesystem gốc chỉ đọc và bỏ toàn bộ Linux capabilities. Smoke đạt trên image API 4d5ca05e69f3, web dca580644205. Migration image 8815bf58a4e2. |
| Probe backup | Snapshot có đủ ba file và chưa quá hạn trả mã 0. Snapshot thiếu hoặc quá ngưỡng tuổi trả mã khác 0. |
| Rollback image local | Chạy release, quay về cặp image local trước và trở lại release. Smoke HTTPS, đọc hồ sơ/tệp, SSE và xác thực qua các image đã kiểm tra. Diễn tập dùng cùng schema và volume fixture. |
| CI và môi trường đích | Workflow khai báo kiểm thử, Chromium, schema diff và build Docker. YAML được parse local. Chưa có run CI từ xa hoặc xác minh public/staging. Lệnh npm sbom offline không xuất được BOM hợp lệ cho layout pnpm. SBOM/SCA được duyệt vẫn là cổng phát hành. |

Log thô được ghi trong /tmp/customerhub-phase16-*.log của lần chạy trên máy
này. Không gom khóa, nội dung câu hỏi hoặc dữ liệu khách hàng vào báo cáo.
Cổng còn mở được theo dõi trong [sổ rủi ro](risk-register.md) và
[runbook triển khai/khôi phục](deployment-runbook.md).
