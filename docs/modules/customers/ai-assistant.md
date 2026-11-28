# Trợ lý AI CustomerHub

Mở workspace rồi chọn **Trợ lý AI**. Từ hồ sơ khách hàng, có thể chọn **Hỏi
trợ lý** để dùng hồ sơ đang mở. Câu hỏi và kết quả trên màn hình tồn tại
trong phiên xem trang. Chọn **Cuộc trò chuyện mới** để xóa các lượt đang hiển
thị.

## Câu hỏi có thể dùng

| Việc cần làm | Câu hỏi mẫu |
| --- | --- |
| Tìm khách hàng theo từ khóa | Tìm khách hàng "Công ty Đà Nẵng" |
| Lọc tập khách hàng | Tìm khách hàng tiềm năng ở Đà Nẵng |
| Tóm tắt hồ sơ | Tóm tắt hồ sơ khách hàng ABC-001 |
| Phân tích tương tác trong 90 ngày | Phân tích tương tác ABC-001 |
| Gợi ý chăm sóc theo tương tác và công việc | Gợi ý chăm sóc ABC-001 |
| Đối chiếu hồ sơ có dấu hiệu trùng | Kiểm tra trùng ABC-001 |
| Báo cáo theo kỳ và nhóm chỉ số | Báo cáo theo nguồn tháng trước |
| Báo cáo cho khoảng ngày cụ thể | Báo cáo tăng trưởng từ 2026-11-01 đến 2026-11-30 theo tuần |

Khi có nhiều kết quả, chọn đúng hồ sơ để trợ lý tiếp tục. Có thể dùng tên
trong dấu ngoặc kép để giữ nguyên cụm từ. Gợi ý trùng dựa trên các tín hiệu
đã lưu như tên, điện thoại, email và mã số thuế. Việc xác nhận và gộp hồ sơ
thực hiện tại màn hình hồ sơ khách hàng theo quyền hiện có.

Báo cáo hỗ trợ tăng trưởng, nguồn, tỉnh/thành, nhóm, trạng thái và hiệu suất
nhân viên. Khoảng ngày tối đa là 366 ngày, tính theo múi giờ Việt Nam. Hiệu
suất nhân viên và nút **Tải CSV** yêu cầu quyền tương ứng của Phân tích.

## Quyền, nguồn dữ liệu và nhật ký

Trợ lý dùng sáu công cụ đọc được định nghĩa trên API. Kết quả lấy từ
PostgreSQL của workspace hiện tại. Mỗi công cụ và các bộ lọc nhạy cảm kiểm tra
quyền tương ứng, ví dụ quyền tương tác, công việc hoặc hiệu suất nhân viên.
OWNER có thể giới hạn quyền `assistant.use` trong **Quản trị → Vai trò và quyền**.

**Nhật ký bảo mật** lưu thời điểm, người thực hiện, tên công cụ, chế độ xử lý
và kết quả kiểm tra. Nhật ký không ghi câu hỏi, dữ liệu trả về hoặc khóa API.
Mỗi tài khoản có tối đa 12 lượt yêu cầu trong một phút và 40 lượt OpenAI
trong 24 giờ tại mỗi workspace.

## Tùy chọn OpenAI

Chế độ cục bộ xử lý các mẫu câu tiếng Việt và chạy ngay không cần khóa API.
Để dùng OpenAI cho cách hỏi linh hoạt hơn, cấu hình
`CUSTOMERHUB_OPENAI_API_KEY` và `CUSTOMERHUB_OPENAI_MODEL` trong môi trường API
hoặc `apps/api/.env` trên máy cục bộ. Dùng tên một model Responses API hỗ trợ
function calling, rồi khởi động lại API.
[Hướng dẫn function calling của OpenAI](https://developers.openai.com/api/docs/guides/function-calling)

OWNER bật **Cho phép gửi câu hỏi tới OpenAI khi người dùng chọn** tại
**Quản trị → Cấu hình**. Trợ lý chỉ gửi câu hỏi khi người dùng chọn ô OpenAI
cho chính lượt đó. CustomerHub gửi văn bản đã nhập và mô tả công cụ được cấp
quyền. Truy vấn, dữ liệu PostgreSQL và kết quả công cụ vẫn nằm trong CustomerHub.
Nếu kết nối OpenAI gặp lỗi, trợ lý dùng lại chế độ cục bộ. Không nhập khóa
API hay mật khẩu vào câu hỏi.

Migration `20261128160000_ai_intelligence` thêm tùy chọn workspace với giá
trị mặc định tắt, rồi dùng bảng nhật ký bảo mật sẵn có để ghi thao tác.
