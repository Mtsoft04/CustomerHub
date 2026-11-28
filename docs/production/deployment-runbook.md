# Quy trình triển khai, kiểm tra và rollback

## Điều kiện và cấu hình

compose.production.yaml là mẫu chạy một API và một ingress trên Docker. Postgres,
secret store, TLS, lưu trữ offsite và hệ thống giám sát do môi trường đích cấp.
Compose dev giữ nguyên. Dùng project Docker riêng với database, volume và secret
riêng ở staging. Cổng HTTPS của mẫu mặc định bind 127.0.0.1:8443. Quyết định
mở cổng ngoài, DNS và chứng chỉ công khai thuộc đợt triển khai được duyệt.

| Biến Compose | Giá trị cần cung cấp |
| --- | --- |
| CUSTOMERHUB_RUNTIME_DATABASE_URL_FILE | Tệp chứa URL liên kết của role runtime, đọc được bởi uid 1000 của container. |
| CUSTOMERHUB_MIGRATION_DATABASE_URL_FILE | Tệp URL của role schema/migration, mount riêng vào tác vụ một lần. |
| CUSTOMERHUB_TLS_DIRECTORY | Thư mục chứa fullchain.pem và privkey.pem, quyền đọc phù hợp uid/gid Nginx. |
| CUSTOMERHUB_API_ENV_FILE | Tệp server tùy chọn cho nhà cung cấp, kết nối tích hợp và các biến API. Nếu bỏ trống, các tính năng cần cấu hình riêng dùng mặc định. |
| CUSTOMERHUB_API_IMAGE, CUSTOMERHUB_WEB_IMAGE, CUSTOMERHUB_MIGRATION_IMAGE | Docker reference theo digest do CI tạo và được duyệt. |
| CUSTOMERHUB_HTTPS_BIND, CUSTOMERHUB_HTTPS_PORT | Interface và cổng đã phê duyệt. Mặc định dùng loopback cho staging local. |

Lưu tệp chứa URL, khóa và TLS bên ngoài build context trong vùng riêng. Tổ chức
quyền đọc theo UID/GID container. Kiểm tra DB TLS và CA theo nhà cung cấp khi DB
qua mạng. API chỉ hiện diện trong mạng riêng và tin header do ingress chuyển.
Không kết nối dịch vụ không tin cậy vào mạng này. Khi topology đổi, phải xét
lại trusted proxy và giới hạn IP. Không bind trực tiếp cổng API hoặc PostgreSQL
ra Internet.

## Phát hành

1. Ghi commit, kết quả CI, image digest và phiên bản trước. Duyệt SBOM/quét lỗ hổng.
2. Kiểm tra trạng thái schema và xác nhận backup đã phục hồi được. Với snapshot
   đồng bộ tệp, dừng tất cả writer, kể cả worker và webhook. Sau khi ứng dụng
   dừng ghi, dùng recovery.sh với cờ quiesced. Chuyển archive đã mã hóa sang nơi
   lưu riêng và kiểm tra lịch sử phục hồi.
3. Tạo bản sao staging có dữ liệu tương đương, thử upgrade từ phiên bản cũ và
   kiểm tra khóa, thời gian và quy trình lùi. Tại đích, dùng role schema chạy
   tác vụ sau một lần. Không để API tự chạy migration khi khởi động.

       docker compose -p PROJECT --env-file /private/release.env -f compose.production.yaml run --rm --no-deps migrate

4. Bằng role schema, chạy infrastructure/docker/postgres/runtime-grants.sql
   với CUSTOMERHUB_RUNTIME_ROLE là tên role ứng dụng đã tạo. Kiểm tra role
   runtime đọc/ghi nghiệp vụ nhưng không sửa audit_logs, không truy cập bảng
   Prisma migration và không có quyền tạo đối tượng trong schema public.
5. Dùng ảnh digest đã có ở máy đích để khởi động; không build tại máy đích.

       docker compose -p PROJECT --env-file /private/release.env -f compose.production.yaml up -d --no-build api web

6. Kiểm tra health qua HTTPS với chứng chỉ hợp lệ, login/thu hồi bằng tài khoản
   staging, phân quyền chéo workspace, deep link SPA, CSP, xuất báo cáo và SSE.
   Xác nhận cảnh báo thử và đối chiếu request ID frontend–ingress–API. Theo dõi
   5xx, độ trễ, dung lượng, kết nối PostgreSQL và hàng đợi trong thời gian quan sát.

## Backup, kiểm tra và khôi phục

Với PostgreSQL Docker, sau khi dừng writer và xác nhận đúng container, dùng
script để lưu pg_dump dạng custom, tar của volume upload và SHA256SUMS. Chọn
tên thư mục snapshot mới trong thư mục cục bộ bảo mật.

    infrastructure/backups/postgres/recovery.sh backup POSTGRES_CONTAINER PRIVATE_FILES_VOLUME /private/snapshots/NEW_NAME --quiesced

Với DB quản lý bên ngoài, lấy backup bằng runbook nhà cung cấp hoặc pg_dump chạy
trong cùng khoảng đã dừng ghi, cùng snapshot của volume. Role credentials và
quyền schema được cấp lại riêng. Diễn tập trên DB tên kết thúc bằng _restore_test
và volume riêng rỗng. Script kiểm tra checksum, DB rỗng, tên/mẫu tar và nạp DB
trong một transaction. Nếu phần tệp lỗi sau khi DB đã nạp, dùng DB và volume
cô lập mới cho lần diễn tập lại.

    infrastructure/backups/postgres/recovery.sh restore-test NEW_POSTGRES_CONTAINER EMPTY_FILES_VOLUME /private/snapshots/NEW_NAME

So số bản ghi chính, lịch sử migration, checksum tệp, quyền runtime và thử tải
tệp qua API. Đo riêng thời gian phục vụ lại. Bản sao local chưa thay thế lưu
trữ mã hóa ngoài máy và RPO/RTO được duyệt.

## Rollback và trực vận hành

Dừng rollout nếu readiness, quyền, TLS hoặc smoke thất bại. Nếu bản cũ đã
được thử với schema hiện tại, pin lại digest cũ và kiểm tra sau khởi động.
Nếu thay đổi schema không tương thích, ưu tiên bản sửa tiến. Chỉ phục hồi DB
và tệp sang đích mới theo runbook sự cố, có phê duyệt về khoảng dữ liệu từ
snapshot đến thời điểm sự cố. Không dùng down -v, migrate reset hoặc pg_restore
--clean trên dữ liệu dùng chung.

Probe local có mã thoát khác 0 khi readiness TLS thất bại hoặc snapshot quá cũ.

    node scripts/customerhub-production-probe.mjs https https://staging.example.test 5000
    node scripts/customerhub-production-probe.mjs backup /private/snapshots/LATEST 24

Kết nối probe với công cụ trực, gán người nhận và thử cảnh báo. Ngưỡng là tham
số kiểm tra, cần thay bằng SLO/RPO đã thống nhất. Kiểm tra cả độ đủ của snapshot
và khôi phục định kỳ. Log tham chiếu tránh URL đầy đủ và header nhạy cảm. Vận
hành tiếp tục kiểm tra thay vòng khóa, retention log và quyền đọc log.
