# Audit ban đầu Phase 7

Môi trường đã kiểm tra gồm Node 26.10.0, pnpm 12.23.0, PostgreSQL Docker,
NestJS, Prisma 7, React, Vite, TanStack Query, React Router và shadcn/Base UI.
Workspace hiện chứa hai ứng dụng thực tế. Design tokens và UI đang nằm
trong web. Các thư mục packages chưa có package dùng chung có thể import.
Storybook dùng cấu hình React/Vite sẵn có. Repository có thay đổi đang làm.
Tệp môi trường được Git bỏ qua.

Database local ở đầu Phase 7 có 4 migration đã áp dụng, 10 khách hàng,
6 liên hệ và 0 khách hàng bị xóa mềm. Có index mã theo workspace, trạng thái,
tên, một liên hệ chính và timeline tương tác.

| Hạng mục | Trạng thái đầu kỳ | Bằng chứng và khoảng trống |
| --- | --- | --- |
| Đăng nhập và phiên | COMPLETE | AuthGuard mặc định, scrypt, token mờ băm SHA-256, TTL 8 giờ, kiểm tra phiên bản và trạng thái user |
| Workspace isolation hiện có | PARTIAL | Các truy vấn khách hàng, liên hệ và timeline có lọc tenant. Chưa có Workspace Context và permission chung |
| Khách hàng và danh sách | PARTIAL | CRUD và xóa mềm, tìm kiếm, lọc trạng thái/loại, cursor. Chưa có khôi phục, thao tác hàng loạt, cột và sắp xếp |
| Liên hệ và tương tác | PARTIAL | Có CRUD cơ bản, unique liên hệ chính và timeline có phân trang. Thiếu trường doanh nghiệp và lọc thời gian |
| Audit, ghi chú, việc, tệp | MISSING | Chưa có bảng hoặc API riêng |
| Phân loại, chủ sở hữu, trường tùy chỉnh | MISSING | Chưa có schema hoặc API |
| Nhập/xuất, trùng lặp, hợp nhất | MISSING | Chưa có workflow |
| Kiểm thử | NEEDS REFACTORING | Node test và PostgreSQL integration đã có. Cần tách rõ database test, bổ sung E2E và đo tải |
| Phiên trình duyệt | COMPLETE | Cache theo phiên và workspace. Bearer trong bộ nhớ, không dùng cookie cho API |
