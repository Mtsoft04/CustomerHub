# Kiểm thử Phase 7

## Chạy trên PostgreSQL biệt lập

Docker PostgreSQL local cần có database riêng `customerhub_phase7_test`.
Runner sử dụng kết nối test trên loopback và từ chối tên database thiếu
hậu tố `_test`. Có thể cung cấp `TEST_DATABASE_URL` qua môi trường nếu dùng
database kiểm thử khác. Các fixture dùng giao dịch rollback. Tệp test được lưu
ở thư mục tạm riêng và dọn khi hoàn tất.

```sh
docker compose up -d postgres
node scripts/customerhub-test-db.mjs
pnpm --filter @customerhub/api lint
pnpm --filter web lint
pnpm --filter web build
pnpm --filter web build-storybook
```

Để kiểm thử bản web vừa build, chạy `pnpm --filter web preview --host 127.0.0.1`
và dùng Chromium từ Playwright hoặc đặt `CHROMIUM_EXECUTABLE` trỏ tới Chrome
trên máy. Runner dùng backend test trên cổng động và chuyển các request API
trong browser tới backend này. Bật `CUSTOMERHUB_BENCHMARK=1` để chạy kèm phép
đo 10.000 khách hàng. Đặt `WEB_TEST_URL` theo cổng bản web.
```sh
WEB_TEST_URL=http://127.0.0.1:4173 node scripts/customerhub-browser-test.mjs
```

## Kết quả PostgreSQL và build

- Node test runner báo 20/20 trên PostgreSQL riêng. Bao gồm 13 ca tích hợp,
  suite chứa các ca này và 6 kiểm thử đơn vị hoặc smoke.
- Kiểm tra xác thực, quyền VIEWER, workspace chéo và ID con, tạo và sửa hồ sơ,
  thùng rác, phân trang, liên hệ chính, audit bất biến và che PII. Kiểm thử tệp
  riêng, nhập CSV và XLSX có ánh xạ trường tùy chỉnh, xuất CSV/XLSX,
  phát hiện trùng và gộp giữ liên kết task hoặc activity.
- Backend lint và build thành công. Web build thành công, web lint trả mã 0
  còn cảnh báo Fast Refresh ở UI/shared hooks và một số cảnh báo sẵn có.
  Storybook build thành công, còn cảnh báo kích thước chunk Storybook.
- Storybook Vitest chạy 5 tệp, 13/13 bài đạt.
- Cả API trực tiếp và proxy Vite trả `status: ok` và `database: connected`
  ở `GET /api/v1/health`. Swagger development ở `/docs` có 42 đường dẫn liên quan khách hàng.

## Kết quả trình duyệt

Playwright với Chromium chạy hết luồng trên bản web đã build ở desktop
1440×900 và mobile 390×844. Luồng gồm đăng nhập, tìm không dấu, tạo và sửa
khách hàng, thêm liên hệ, ghi tương tác, hoàn thành công việc, ghi chú, gán
phân loại và owner, nhập giá trị tùy chỉnh, upload và download PDF, gộp và
xem audit, nhập CSV có dòng lỗi, lọc, chỉnh cột, thao tác hàng loạt, xóa mềm,
khôi phục, xuất theo bộ lọc, dark mode, đăng xuất và đăng nhập lại với VIEWER.
Đường dẫn workspace ngoài quyền trả 404 đúng dự kiến. Phần kiểm thử nghiệp vụ
này dùng tài khoản và dữ liệu hư cấu trong database riêng, còn smoke local
xác nhận kết nối PostgreSQL đang dùng.

## Benchmark 10.000 khách hàng

Đo qua HTTP loopback, NestJS trên Node.js 26.10.0, PostgreSQL 18 Docker,
MacBookPro18,1 Apple M1 Pro, RAM 16 GiB. Dữ liệu thử gồm 10.000 khách hàng hư cấu trong
một workspace. Mỗi trường hợp chạy 12 lần tuần tự với 2 lần làm nóng,
kích thước trang 25. Thời gian gồm round trip HTTP, truy vấn và đọc JSON.

| Truy vấn | Trung vị | Cao nhất |
| --- | ---: | ---: |
| Trang đầu | 15,3 ms | 18,6 ms |
| Trang 400 | 17,6 ms | 22,4 ms |
| Lọc ACTIVE | 11,8 ms | 14,4 ms |
| Tìm tên tiếng Việt không dấu, một kết quả | 64,3 ms | 65,3 ms |

Phép đo lấy ở chế độ một yêu cầu nối tiếp và chưa đo tải nhiều người,
import/xuất 10.000 dòng hoặc PostgreSQL production.
