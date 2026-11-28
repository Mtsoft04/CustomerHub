# Kiểm toán độc lập mức độ sẵn sàng production của CustomerHub

**Ngày kiểm toán:** 28/11/2026 (Việt Nam)  
**Quyết định go-live: NO-GO.** Chưa có bản phát hành truy nguyên được tới CI, chưa thử nâng cấp và rollback với dữ liệu đại diện, chưa chứng minh khôi phục từ bản sao ngoài máy, và chưa kiểm tra hạ tầng đích. Probe backup hiện còn báo đạt với bản sao lỗi.

**Mức sẵn sàng kỹ thuật local: CONDITIONAL GO cho staging nội bộ dùng dữ liệu giả.** API, schema mới, khôi phục một bộ dữ liệu và HTTPS trên loopback đã qua kiểm tra. Cổng cô lập workspace chỉ đạt trong phạm vi các đường truy cập đã test. Tải lên tệp bị khóa khi chạy production. Kết quả staging này chưa đủ để đưa dữ liệu thật vào hệ thống.

## Phạm vi và phương pháp

Đọc mã nguồn checkout có HEAD `0064fb3` và có thay đổi trong cây làm việc. Workflow production cùng một số thành phần release chưa vào commit. Đối chiếu báo cáo Phase 16 và runbook với cấu hình, mã, SQL và kết quả chạy mới. Không dựa vào điểm sẵn sàng hay kết luận của đợt trước.

Chạy API, Chromium, benchmark, migration, backup và restore trên PostgreSQL 18, container, volume, chứng chỉ và tài khoản dành riêng cho kiểm toán. Docker Server 29.9.3 và Compose 5.7.0. HTTPS chỉ bind loopback. Không chạy migration lên cơ sở dữ liệu đang dùng, đọc dữ liệu khách hàng, gọi nhà cung cấp bên ngoài hoặc triển khai công khai. Không đưa giá trị từ `.env`, thông tin đăng nhập hay private key vào báo cáo. Báo cáo này là thay đổi duy nhất đối với nội dung dự án trong đợt kiểm toán.

P0 là cổng bắt buộc chặn go-live. P1 là rủi ro cao hoặc chức năng quan trọng cần xử lý trước khi mở phạm vi liên quan. P2 là điểm yếu cần có biện pháp giảm thiểu và kế hoạch sửa. P3 là vấn đề bảo trì. P0 do thiếu bằng chứng được ghi rõ để phân biệt với lỗi đã tái hiện.

## Bằng chứng chạy lại độc lập

| Hạng mục | Kết quả quan sát |
| --- | --- |
| API và kiểm thử hồi quy | `node scripts/customerhub-test-db.mjs` thành công trên DB trống riêng, **33 đạt, 0 lỗi, 0 bỏ qua**, khoảng 10,74 giây trong trình chạy test. Có test membership, truy cập chéo workspace, nhập/xuất, download tệp, webhook, automation, retention, giới hạn đăng nhập, hết hạn và thu hồi phiên. |
| Schema và migration | Áp dụng **19 migration** trên DB trống. `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` trả mã 0 và `No difference detected`. Image migration áp dụng đủ 19 migration lên một DB trống khác, và báo `No pending migrations to apply` trên DB đã restore. |
| Frontend và build | Lint API trả mã 0. Lint web trả mã 0 và có **14 cảnh báo**. Build web thành công. Chromium qua kiểm tra desktop 1440×900 và mobile 390×844 với build preview và API dành riêng. |
| Backup và restore | Bản sao đúng phục hồi được 19 migration và 1 bản ghi đính kèm. Tệp tải qua API khớp SHA-256 `72f321be1609457973ebd14b1b33a065d965ff32d7f1c6308b31b35728b0dfe3`. Restore từ chối archive lệch checksum và từ chối lần chạy lại vào DB có dữ liệu. Script backup tạo được bản sao metadata có tệp nhưng volume nguồn rỗng. Probe báo `ok:true` cho cả bản sao lệch DB/tệp và bản sao bị sửa sau khi tạo checksum. |
| HTTPS và smoke trên image | Với CA local được cấp cho Node, HTTPS probe trả **200 trong 53 ms** ở một lần đo. Qua TLS kiểm tra được HSTS, CSP nonce khớp HTML, `X-Frame-Options: DENY`, deep link SPA, asset không tồn tại trả 404, chưa đăng nhập trả 401, login, download, SSE và thu hồi sau logout. Chromium đăng nhập và đổi giao diện dưới CSP. Tài khoản OWNER gửi PDF giả hợp lệ nhận **503**. |
| Quyền runtime | Trên DB khôi phục, `has_schema_privilege` và `has_table_privilege` xác nhận role runtime không có CREATE trên schema public, không đọc được `_prisma_migrations` và không xóa được `audit_logs`. Role này có UPDATE/DELETE trên `security_events`. PostgreSQL có 0 bảng public bật RLS. |
| Thử lùi image | Compose tạo lại API và web khi chỉ định các tag local `phase16-before-openssl`. HTTPS readiness trả 200 trên DB đã ở schema mới. Hai tag có ID khác với bộ `:local`. Phép thử chỉ kiểm tra readiness trên cùng schema và chưa xác nhận rollback nghiệp vụ của ứng viên release. |
| Container | Image Linux ARM64. API và migration dùng user `node`, web dùng `nginx`. Runtime API/web có root filesystem read-only và drop ALL capabilities. API không publish cổng, web chỉ publish 127.0.0.1:8446. |
| Hiệu năng | 10.000 khách giả, 12 lần gọi tuần tự cho mỗi truy vấn. Trung vị/tối đa tính bằng ms: trang đầu 16,4/21,6, trang cuối 19,2/22,9, lọc trạng thái 13,2/15,9, tìm tên không dấu 66,2/74,4. Chưa đo tải đồng thời, p95 theo SLO hay mức ổn định dài hạn. |

Image ID kiểm tra bằng `docker image inspect`, theo thứ tự API, migration, web:

- `sha256:4d5ca05e69f3a9f986896c682ded6d7528e5df96e55d37ba867d9e0974c72a44`
- `sha256:8815bf58a4e24d8e6661e268f105a750ced8ecd1699b7b89cb796674d2bb7520`
- `sha256:dca58064420546bb0e18c3a8946d9addf358bfd40e03ccc513c9c8b996dc2190`

Đây là ID cục bộ. SHA-256 của module đính kèm đã build và module tương ứng trong image API trùng nhau. Không có bằng chứng truy nguyên toàn bộ image hoặc kết quả CI của release candidate này.

## Các phát hiện

### P0-01 — Bản phát hành và môi trường đích chưa được xác nhận

**Bằng chứng và cách lặp.** `git ls-files --error-unmatch .github/workflows/production-readiness.yml` không tìm thấy workflow trong index. Tệp đang có cấu hình chạy lint, PostgreSQL test, Chromium và build image. Đọc bước cuối để xác nhận workflow chưa sinh SBOM, quét image, ký hoặc xuất bằng chứng provenance. So ID từ `docker image inspect` với hồ sơ phát hành. Đợt này chỉ có ID image ARM64 local và TLS với chứng chỉ thử. Chưa có CI thành công gắn commit, image digest đã duyệt, chứng chỉ public đáng tin, bản xác minh đường kết nối DB có TLS hoặc cấu hình ingress/firewall và cấp phát secret tại đích. [Workflow](../../.github/workflows/production-readiness.yml) · [Compose](../../compose.production.yaml) · [Runbook](deployment-runbook.md)

**Tác động.** Có thể phát hành sai image hoặc phát hành trước khi xác minh được quyền truy cập, chuỗi TLS, lỗ hổng phụ thuộc và khả năng vận hành.

**Khắc phục.** Xác định commit và kiến trúc đích, chạy CI và lưu bằng chứng, tạo SBOM, chốt kết quả quét và digest đã duyệt. Dùng chính digest đó để kiểm tra staging, kiểm tra phân vùng ingress/API/DB, hostname và vòng đời chứng chỉ, xác minh CA DB, truyền và xoay secret, thử smoke và cảnh báo. Việc thực hiện tại hạ tầng đích cần phê duyệt của chủ hệ thống.

### P0-02 — Tính toàn vẹn của bộ khôi phục và DR chưa đạt cổng release

**Bằng chứng và cách lặp.** Dùng riêng DB giả có một bản ghi đính kèm và hai volume kiểm toán, một có đúng tệp, một rỗng. Chạy `recovery.sh backup` với mỗi volume sau khi dừng ghi. `tar -tf` trên bản sao với volume rỗng chỉ có `./` trong khi truy vấn DB trả một đính kèm. Cả hai bản sao đều được ghi checksum. Trong một bản sao thử nghiệm khác, sửa archive sau khi tạo manifest và chạy `node scripts/customerhub-production-probe.mjs backup <thư-mục-thử>`. Probe vẫn trả `ok:true`. Restore trên DB riêng từ chối checksum sai. Nhánh backup chỉ xác nhận cấu trúc của từng archive và cờ `--quiesced` do người vận hành cung cấp. Nhánh restore nạp DB trước rồi mới giải nén tệp. Chưa xác minh sao lưu ngoài máy, lịch chạy, mã hóa, cách lấy lại khóa, hoặc RPO/RTO. [Backup và restore](../../infrastructure/backups/postgres/recovery.sh) · [Probe](../../scripts/customerhub-production-probe.mjs) · [Runbook](deployment-runbook.md)

**Tác động.** Có thể nhận tín hiệu backup xanh nhưng khi mất máy vẫn mất tệp. Nếu restore tệp lỗi sau khi DB đã nạp, bộ khôi phục còn dở dang và cần đích mới.

**Khắc phục.** Tạo manifest gắn DB và volume với cùng recovery point, kiểm kê khóa tệp và kích thước hoặc checksum đối chiếu với metadata trước khi công nhận snapshot. Kiểm tra manifest ở probe và ở cổng nghiệm thu restore. Kiểm soát việc dừng tất cả writer, chuyển bản sao mã hóa ra ngoài máy, diễn tập từ bản sao đó đến lần tải tệp thành công và đo RPO/RTO đã được duyệt.

### P0-03 — Chưa chứng minh nâng cấp và rollback trên schema có dữ liệu đại diện

**Bằng chứng và cách lặp.** Kết quả 19 migration và schema diff là trên DB trống, hoặc chạy lại trên DB đã ở schema mới. Đọc migration search để kiểm tra `ALTER TABLE` với generated columns `STORED`, chỉ mục và `lock_timeout` 5 giây. Kiểm tra runbook và hồ sơ đích để tìm kết quả nâng cấp từ baseline đang phục vụ, thời gian khóa, smoke với bản cũ và đối chiếu dữ liệu. Lần thử lùi image local chỉ đạt HTTPS readiness trên schema mới. Chưa có hồ sơ diễn tập trên baseline đại diện. [Migration có thay đổi cấu trúc bảng](../../apps/api/prisma/migrations/20261128080000_customer_search_activity/migration.sql) · [Runbook](deployment-runbook.md)

**Tác động.** Dữ liệu cũ có thể không qua ràng buộc mới. Chi phí ghi lại bảng, thời gian giữ khóa hoặc thay đổi schema không tương thích có thể kéo dài gián đoạn và khiến rollback image không đủ.

**Khắc phục.** Diễn tập từ đúng schema baseline trên bản sao ẩn danh hoặc dữ liệu giả đủ quy mô và đặc tính. Kiểm tra xung đột dữ liệu trước DDL, đo lock và thời gian, đối chiếu số lượng/ràng buộc, chạy cả app mới và image trước đó trong phạm vi hỗ trợ. Ghi điều kiện dừng và đường sửa tiến hoặc restore đồng bộ sang đích mới.

### P1-01 — Cắt chức năng tải lên tệp trong production

**Bằng chứng và cách lặp.** Trên Compose riêng chạy `NODE_ENV=production`, đăng nhập bằng OWNER giả có quyền tải lên, gửi PDF giả hợp lệ rất nhỏ bằng multipart tới endpoint đính kèm. Nhận 503, trong khi tải xuống tệp đã phục hồi nhận 200. `AttachmentsService.upload` chặn theo môi trường. Interceptor multipart chạy trước handler. Readiness chỉ ping DB. [Dịch vụ đính kèm](../../apps/api/src/modules/customer-attachments/attachments.service.ts#L58) · [Multipart](../../apps/api/src/modules/customer-attachments/attachments.module.ts#L26) · [Readiness](../../apps/api/src/modules/health/health.controller.ts#L20)

**Tác động.** Môi trường báo sẵn sàng và có thể hiển thị luồng upload dù chức năng bị khóa. Proxy/API vẫn xử lý multipart trong giới hạn cho cấu hình đó. Kiểm thử upload ở test mode không bao phủ hành vi production.

**Khắc phục.** Nếu release loại trừ upload, biểu thị rõ trạng thái trên giao diện và chặn trước multipart. Nếu upload thuộc phạm vi release, giữ khóa cho đến khi có luồng cách ly, quét file, quyền truy cập, quota và kiểm thử trên image production. Bổ sung probe hoặc smoke riêng cho khả năng đọc file.

### P1-02 — Bảo vệ tài khoản đặc quyền và vòng đời secret chưa đủ bằng chứng

**Bằng chứng và cách lặp.** `auth.service.ts` dùng mật khẩu scrypt và token ngẫu nhiên lưu dạng hash, session 8 giờ, có thu hồi khi đổi mật khẩu. Test giới hạn login và thu hồi đạt. Đọc luồng login, tạo tài khoản và cấu hình proxy để xác nhận chỉ có một yếu tố mật khẩu, bộ đếm dựa trên IP và không có hạn riêng cho mật khẩu tạm trong luồng cấp tài khoản. Đọc `.gitignore`, `.dockerignore` và chạy `git ls-files -- '.env' '.env.*' '*.pem' '*.key'` để kiểm tra đường dẫn được theo dõi mà không hiển thị giá trị. DB runtime và migration có secret file riêng. Chưa có kiểm chứng secret scanning đầy đủ, quản lý và xoay secret ở đích. [Auth](../../apps/api/src/modules/auth/auth.service.ts#L19) · [Cấp tài khoản](../../apps/api/src/modules/administration/administration.service.ts#L104) · [Nginx](../../infrastructure/docker/release/nginx.conf#L55) · [Compose](../../compose.production.yaml)

**Tác động.** Lộ một mật khẩu đặc quyền có thể dẫn đến truy cập dữ liệu thuộc quyền tài khoản đó. Thiếu bằng chứng xoay secret kéo dài thời gian xử lý sự cố.

**Khắc phục.** Áp MFA hoặc SSO có MFA cho tài khoản đặc quyền, cung cấp lời mời dùng một lần có hạn, thiết lập phát hiện thất bại đăng nhập và kiểm tra giới hạn sau topology ingress thực tế. Chạy secret scan được duyệt và diễn tập thu hồi/đổi secret mà không làm gián đoạn các dịch vụ.

### P1-03 — Nhật ký bảo mật sửa được bởi role ứng dụng, giám sát chưa nối kênh trực

**Bằng chứng và cách lặp.** Trên DB restore riêng, chạy `runtime-grants.sql` rồi dùng `has_table_privilege` để xác nhận UPDATE và DELETE trên `security_events` đều đúng. Bảng `audit_logs` được giới hạn riêng. Worker retention cần xóa theo chính sách, nhưng quyền DELETE hiện cấp cho toàn role API. Đối chiếu luồng request ID: ingress truyền ID vào API, workspace guard gọi resolver không chuyển ID này, nên bản ghi audit nhận UUID khác. Runbook nêu cách nối probe với kênh trực. Chưa có bằng chứng nhận được cảnh báo, lưu log tập trung hoặc thử truy vết từ đầu đến cuối. [Quyền DB](../../infrastructure/docker/postgres/runtime-grants.sql#L8) · [Worker retention](../../apps/api/src/modules/administration/retention-worker.ts#L19) · [Request ID API](../../apps/api/src/application.ts#L20) · [Workspace context](../../apps/api/src/modules/workspaces/workspace-context.ts#L31) · [Runbook](deployment-runbook.md)

**Tác động.** Xâm phạm runtime có thể làm thay đổi lịch sử bảo mật. Đội trực có thể nhận biết muộn và khó liên kết hành vi với yêu cầu đã xử lý.

**Khắc phục.** Hạn chế UPDATE/DELETE bằng luồng retention riêng có phạm vi và ghi sự kiện vào kho độc lập khó sửa. Truyền cùng request ID xuyên ingress, API và audit. Thiết lập cảnh báo sẵn sàng, 5xx, độ trễ, backup, dung lượng và job lỗi. Thử phát cảnh báo trên staging và xác minh người trực nhận được.

### P1-04 — Chính sách dữ liệu và tích hợp ngoài hệ thống chưa được nghiệm thu

**Bằng chứng và cách lặp.** Test retention trên dữ liệu giả đạt với đối tượng được bật chính sách. Đọc câu lệnh của worker để xác nhận sự kiện bị xóa theo workspace có cấu hình và thông báo đã đọc đủ điều kiện. Đọc provider AI để xác nhận câu hỏi đi ra ngoài nếu có cấu hình provider. Rà soát cơ chế archive/restore và runbook để tìm vòng đời dữ liệu khách hàng, tệp, export, log và backup, quyền truy cập dữ liệu đã xóa trong bản sao, cùng hồ sơ duyệt egress. Chưa có bằng chứng nghiệm thu các hạng mục này. Đợt audit không gửi dữ liệu ra ngoài. [Worker retention](../../apps/api/src/modules/administration/retention-worker.ts) · [Nhà cung cấp AI](../../apps/api/src/modules/assistant/assistant-provider.ts) · [Connector](../../apps/api/src/modules/integrations/integration-connectors.ts) · [Runbook](deployment-runbook.md)

**Tác động.** Dữ liệu khách hàng có thể tồn tại ngoài thời hạn mong muốn hoặc được gửi ra ngoài phạm vi vận hành đã duyệt khi bật connector, email hoặc AI.

**Khắc phục.** Duyệt danh mục dữ liệu, thời hạn lưu và xóa, quy trình xuất/xóa theo yêu cầu, chính sách backup và kiểm soát egress. Giữ provider chưa được duyệt ở trạng thái tắt. Kiểm tra chính sách bằng dữ liệu giả trước khi mở từng tích hợp.

### P2 — Các rủi ro kỹ thuật cần theo dõi

| Mã | Bằng chứng và cách lặp | Tác động và khắc phục |
| --- | --- | --- |
| P2-01 | Chạy lại `auth.integration.test.mjs` bằng harness DB riêng để kiểm tra truy cập chéo tenant và thay đổi membership. Kiểm tra `pg_class.relrowsecurity` trên DB đã migrate, kết quả là 0 bảng public bật RLS. [Test API](../../apps/api/test/auth.integration.test.mjs) · [Workspace guard](../../apps/api/src/modules/workspaces/workspace-context.ts) · [Prisma schema](../../apps/api/prisma/schema.prisma) | Tenant isolation đạt ở các luồng đã thử. Role DB dùng chung khiến truy vấn thiếu điều kiện tenant có thể vượt lớp bảo vệ ứng dụng. Duy trì ma trận kiểm thử phân quyền cho cả REST, API key, export, webhook, SSE, job và AI. Dùng khóa ngoại ghép khi phù hợp và đánh giá RLS cho bảng nhạy cảm. |
| P2-02 | Kiểm tra mã đọc file, xác thực UUID v4 và mở đường dẫn dưới thư mục private bằng `open(..., 'r')`. Kiểm tra archive restore đã từ chối entry không phải file thường. Phát hiện này dựa trên đọc mã storage. [Storage](../../apps/api/src/modules/customer-attachments/customer-file-storage.ts#L28) · [Restore](../../infrastructure/backups/postgres/recovery.sh) | Nếu quyền ghi volume hoặc tính toàn vẹn volume bị phá vỡ, bước mở tệp có thể theo symlink. Siết quyền mount và quyền sở hữu, mở theo chế độ không theo symlink, xác thực loại tệp ngay trên file descriptor. |
| P2-03 | Đọc cấu hình một API replica, health ping DB và chu kỳ SSE 2,5 giây. Chạy lại benchmark tuần tự và smoke SSE trên staging riêng. [Compose](../../compose.production.yaml) · [Readiness](../../apps/api/src/modules/health/health.controller.ts#L20) · [SSE](../../apps/api/src/modules/notifications/notifications.module.ts#L47) | Chưa có căn cứ về sức chứa đồng thời, tải DB từ polling, phục hồi khi DB chập chờn hay hành vi worker trên nhiều replica. Đặt SLO rồi đo tải đại diện, thử mất kết nối và khởi động lại, kiểm tra backlog và trùng job. |
| P2-04 | CORS production mặc định rỗng và danh sách cấu hình chỉ nhận origin HTTPS xác định. Nginx thay giá trị forwarded bằng peer IP và áp rate limit. Cấu hình API tin nhóm địa chỉ proxy private. CSP cho phép style inline. Đọc cấu hình và chạy smoke qua cùng ingress kiểu production. [CORS](../../apps/api/src/config/environment.ts#L45) · [Proxy](../../apps/api/src/application.ts) · [CSP và proxy](../../infrastructure/docker/release/nginx.conf#L36) | Độ tin cậy của giới hạn IP phụ thuộc topology thực tế. Chỉ cho phép ingress đã duyệt kết nối API, xác minh danh tính của proxy cuối và theo dõi lỗi CSP để thu hẹp policy khi tương thích. |

### P3 — Cảnh báo khi lint và chạy test

**Bằng chứng và cách lặp.** Chạy `pnpm --filter web lint` để thấy 14 cảnh báo, gồm quy tắc React Fast Refresh và cập nhật state trong effect. Chạy lại harness API/Chromium trên DB giả để quan sát cảnh báo `pg` về gọi query khi client còn đang xử lý query. Lint và test vẫn trả mã 0. [Mã giao diện](../../apps/web/src) · [Harness API](../../scripts/customerhub-test-db.mjs) · [Harness Chromium](../../scripts/customerhub-browser-test.mjs)

**Tác động và khắc phục.** Cảnh báo `pg` có thể trở thành lỗi tương thích trong lần nâng cấp driver. Truy ra lời gọi phát sinh trong test cô lập và sửa trước khi nâng cấp. Xử lý cảnh báo lint theo phạm vi module.

## Điều kiện nghiệm thu go-live

- Bản phát hành đã truy nguyên được từ commit, CI, SBOM và kết quả quét tới digest đúng kiến trúc đích.
- Ma trận phân quyền và cô lập tenant đạt trên image dự kiến phát hành. Tài khoản đặc quyền và secret được nghiệm thu trên cấu hình đích.
- Nâng cấp từ baseline, rollback trong phạm vi schema tương thích, backup đồng bộ DB/tệp và restore từ nơi lưu ngoài máy đã diễn tập. Đo và đạt RPO/RTO đã duyệt.
- Ingress, TLS công khai, database TLS, egress, log, người trực và cảnh báo được kiểm tra trên staging tương đương đích. Chủ hệ thống phê duyệt phạm vi upload, tích hợp và chính sách dữ liệu.
- Ghi bằng chứng vào runbook cho đúng release candidate. Quyết định giữ **NO-GO** cho tới khi các cổng bắt buộc đạt.
