# Lộ trình CustomerHub Phase 8–15

| Phase | Trạng thái | Phạm vi và phụ thuộc |
| --- | --- | --- |
| 8 · Dashboard & Analytics | Đã triển khai local | Tổng quan, biểu đồ theo kỳ, nguồn, tỉnh/thành, nhóm, trạng thái, hoạt động nhân viên, báo cáo CSV/XLSX và tùy chỉnh theo người dùng. [Hướng dẫn](../modules/customers/analytics.md) |
| 9 · Customer 360° | Đã triển khai local cho dữ liệu nội bộ | Hồ sơ hợp nhất, dòng thời gian, quan hệ, phân khúc và Health Score có giải thích. Đọc giao dịch đã lưu với thông tin nguồn. Kết nối dữ liệu bên ngoài thuộc Phase 10. [Hướng dẫn](../modules/customers/customer-360.md) |
| 10 · Data Integration Center | Đã triển khai local | Quản lý nguồn REST, PostgreSQL, Google Sheets, Excel/CSV và webhook. Ánh xạ, lịch, nhật ký, xử lý xung đột và giao dịch trong Customer 360°. Nguồn thật từ xa cần hồ sơ kết nối máy chủ. [Hướng dẫn](../modules/customers/integration-center.md) |
| 11 · Sales Pipeline | Đã triển khai local | Khách hàng tiềm năng, cơ hội, Kanban, cấu hình giai đoạn, giá trị dự kiến, dự báo theo tiền tệ và tỷ lệ chốt dựa trên lịch sử. [Hướng dẫn](../modules/customers/sales-pipeline.md) |
| 12 · Workflow Automation | Đã triển khai local | Trình tạo quy tắc theo sự kiện khách hàng và bán hàng, phân công, tạo việc, đổi trạng thái, nhắc chăm sóc, nhật ký và chạy lại. [Hướng dẫn](../modules/customers/workflow-automation.md) |
| 13 · Notification Center | Đã triển khai local | Hộp thư cá nhân, cập nhật số chưa đọc, nhắc đến hạn, thông báo phân công, tùy chọn theo loại và email qua Resend khi có cấu hình máy chủ. [Hướng dẫn](../modules/customers/notification-center.md) |
| 14 · Administration | Đã triển khai local | Quản lý thành viên, tổ chức và workspace, quyền theo vai trò, cấu hình, phiên cá nhân, nhật ký bảo mật, lưu giữ và API key chỉ đọc theo phạm vi. [Hướng dẫn](../modules/customers/administration.md) |
| 15 · AI Intelligence | Đã triển khai local | Trợ lý tiếng Việt, tìm khách hàng, tóm tắt, phân tích tương tác, gợi ý chăm sóc và trùng lặp, lập báo cáo. Công cụ chỉ đọc theo quyền workspace. OpenAI là tùy chọn của OWNER và từng lượt hỏi. [Hướng dẫn](../modules/customers/ai-assistant.md) |

Giao dịch bên ngoài được nạp qua Trung tâm tích hợp và xuất hiện trong Customer
360°. Định danh nguồn được giữ khi đồng bộ lại hoặc gộp hồ sơ.
