# Tiến độ và bàn giao Phase 7

| Milestone | Trạng thái | Kết quả |
| --- | --- | --- |
| 0. Khảo sát | COMPLETE | Đã lập baseline và kế hoạch cho repo hiện tại |
| 1. Tenant và audit | COMPLETE | Workspace Context, quyền theo vai trò, audit bất biến và che dữ liệu nhạy cảm |
| 2. PostgreSQL | COMPLETE | Migration bổ sung, 12 migration đã áp dụng trên local và database test |
| 3. Danh sách | COMPLETE | Tìm tiếng Việt, bộ lọc, lưu bộ lọc, tùy chọn cột, bulk và thùng rác |
| 4. Hồ sơ chi tiết | COMPLETE | Tổng quan, doanh nghiệp, liên hệ, tương tác, ghi chú, công việc, tệp riêng local và audit |
| 5. Phân loại | COMPLETE | Nhóm, nguồn, thẻ, owner, 10 kiểu trường và quy tắc validation |
| 6. Dữ liệu | COMPLETE | Wizard CSV/XLSX, ánh xạ, báo cáo, xuất theo phạm vi, trùng và gộp |
| 7. Hiệu năng và QA | PARTIAL | 20/20 kiểm thử backend, 13/13 Storybook, Playwright desktop/mobile và benchmark 10.000 hồ sơ đạt. Còn kiểm thử tải đồng thời và rà soát khả năng truy cập đầy đủ |
| Ghi tệp ở production | BLOCKED | Chưa cấu hình lưu trữ production và bộ quét mã độc |

## Thay đổi theo lớp

- Database `apps/api/prisma/schema.prisma` và tám migration Phase 7, từ
  `20261128020000_customer_audit_foundation` đến
  `20261128090000_customer_field_validation`. Xem
  [ERD](../architecture/customer-management-erd.md) và
  [kiến trúc](../architecture/customer-management-architecture.md).
- Backend `apps/api/src/modules/customers`, `activities`, `workspaces`,
  `audit`, `customer-records`, `customer-attachments`, `customer-settings`,
  `customer-data`, bộ lọc lỗi và validation. Các trang module liệt kê API
  theo tài nguyên và Swagger công khai hợp đồng trong development.
- Frontend route `/workspaces/:workspaceId/customers` dùng `CustomerList`.
  Route `/workspaces/:workspaceId/customers/:customerId` dùng `CustomersRoute`
  và hỗ trợ `?tab=`. Các component cùng feature gồm `CustomerEditor`,
  `ContactEditor`, `RecordEditor`, `ArchiveDialog`, `CustomerOverview`,
  `CustomerNotes`, `CustomerTasks`, `CustomerAttachments`,
  `CustomerClassificationPanel`, `AssignmentEditor`,
  `CustomerImport`, `CustomerExport`, `CustomerDuplicates` và `CustomerAudit`.
- Công cụ test `scripts/customerhub-test-db.mjs`,
  `scripts/customerhub-browser-test.mjs`, `apps/api/test`.
- Thư viện bổ sung `@tanstack/react-table` cho bảng, `exceljs` để đọc ghi
  XLSX, `csv-parse` để parse CSV UTF-8 có dấu nháy, `yauzl` để giới hạn và
  kiểm tra ZIP trước khi mở XLSX. Dùng lại Zod, React Hook Form, TanStack Query,
  Next Themes, các UI component và Playwright đã có.

## Migration và dữ liệu

Chạy `pnpm --filter @customerhub/api db:status` sau khi chuẩn bị cấu hình local.
Các migration còn thiếu trong checkout mới áp dụng bằng
`pnpm --filter @customerhub/api db:deploy`. Đã lưu backup PostgreSQL local
trước bước phân loại và công cụ dữ liệu. Đã kiểm tra bảng mục lục backup.
Bản sao lưu phát triển thuộc thư mục tạm có quyền đọc riêng.
Tổng số hiện hữu giữ nguyên 10 khách hàng, 6 liên hệ và 2 tài khoản.
File test và dữ liệu benchmark nằm ngoài dữ liệu đang dùng.

## Giới hạn còn lại

- Tiến độ import theo dõi lúc tải file và trạng thái xử lý. Job xử lý đồng bộ,
  chưa có phần trăm theo dòng hoặc đo tải đồng thời.
- Tùy chọn cột có ẩn hiện, đổi thứ tự, cố định cột tên và đặt lại. Chưa hỗ trợ
  kéo để đổi độ rộng.
- Audit cấp workspace ghi ở DB. Giao diện nhật ký hiện mở từ từng hồ sơ.
- Cần role PostgreSQL production riêng, private object storage, bộ quét tệp,
  chính sách retention cho tệp và import job, cùng kiểm thử tải nhiều người.

[Khảo sát ban đầu](customer-management-audit.md) · [Kế hoạch](customer-management-plan.md)
· [Hướng dẫn chức năng](../modules/customers/overview.md)
· [Ma trận quyền](../security/permission-matrix.md)
· [Kết quả kiểm thử](../testing/customer-management-testing.md)
