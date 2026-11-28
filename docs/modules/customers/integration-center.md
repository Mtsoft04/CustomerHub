# Trung tâm tích hợp dữ liệu

Trong CustomerHub, mở workspace rồi chọn **Tích hợp dữ liệu**. OWNER và ADMIN
có thể tạo nguồn, sửa ánh xạ, bật hoặc tắt, chạy đồng bộ và xử lý các dòng cần
xem lại. Mỗi nguồn có định danh ổn định theo workspace. Đổi tên hiển thị giữ
nguyên định danh đã liên kết.

| Nguồn | Cách sử dụng |
| --- | --- |
| Excel hoặc CSV | Tạo nguồn, chọn XLSX một trang tính hoặc CSV UTF-8, ánh xạ tên cột và tải tệp |
| Webhook | Tạo nguồn, lưu token hiển thị một lần và gửi JSON mảng hoặc đối tượng có trường `rows` |
| REST API | Chọn hồ sơ kết nối HTTPS do máy chủ cấu hình. API nguồn trả mảng JSON hoặc đối tượng có trường `rows` |
| PostgreSQL | Chọn hồ sơ máy chủ và đọc cột đã ánh xạ từ bảng hoặc view chỉ đọc được chỉ định |
| Google Sheets | Chọn hồ sơ máy chủ, dùng hàng đầu làm tên cột. Hỗ trợ access token và OAuth refresh token phía máy chủ |

Nguồn REST, PostgreSQL và Sheets có thể chạy tay hoặc đặt lịch lặp 5–10.080 phút.
Lịch chạy khi API đang hoạt động, kiểm tra nguồn đến hạn mỗi 30 giây. Nguồn tệp
và webhook chạy khi nhận dữ liệu. Một nguồn chỉ có một lần chạy đang xử lý.
Có thể chạy lại thủ công sau khi sửa đầu vào hoặc đợi kỳ tiếp theo.

## Ánh xạ và đầu vào

| Trường CustomerHub | Cách dùng |
| --- | --- |
| `customerCode` | Mã của hồ sơ khách hàng đã có trong workspace |
| `externalCustomerId` | ID khách hàng ổn định ở hệ thống nguồn |
| `externalTransactionId`, `label`, `occurredAt` | Ba trường đi cùng nhau khi nạp giao dịch. Ngày giờ dùng ISO 8601 có múi giờ |
| `amount`, `currency` | Tùy chọn. Nếu có số tiền, thêm mã tiền tệ ba chữ cái. Số tiền giữ tối đa bốn chữ số thập phân |

Có thể đồng bộ định danh khách hàng trước rồi gửi giao dịch sau. Bộ nhập Phase 7
tiếp tục phục vụ tạo khách hàng từ tệp. Phase 10 liên kết với hồ sơ đang dùng.
Nếu hệ thống nguồn còn gửi mã cũ sau một lần gộp, một định danh đã chuyển sang
hồ sơ chính vẫn đồng bộ được qua mã đó.

Giới hạn mỗi lô là 500 dòng dữ liệu. Tệp tải lên tối đa 10 MiB, phản hồi HTTP
được đọc tối đa 2 MiB. REST lấy một phản hồi và PostgreSQL đọc một lô có giới hạn.
Dùng bộ lọc, phân đoạn ở hệ thống nguồn hoặc nhiều nguồn độc lập khi dữ liệu
lớn hơn giới hạn một lô. Ô ngày trong Sheets nên để dạng văn bản ISO 8601
kèm múi giờ. ID dài nên để dạng văn bản để tránh mất chữ số.

## Nhật ký và xung đột

Mỗi lần chạy ghi nguồn, kiểu kích hoạt, thời điểm, trạng thái và số dòng hợp lệ
hoặc cần xử lý. Dòng trùng cùng nội dung được tính hợp lệ và giữ một bản ghi.
Dòng hợp lệ của một lô được ghi cùng các mục cần xử lý trong một giao dịch.
Nếu lỗi hệ thống xảy ra giữa chừng, lần chạy ghi lỗi và dữ liệu trong giao dịch
được rollback.

- Mã hồ sơ sai hoặc thiếu thì sửa dữ liệu nguồn, rồi chạy lại.
- ID nguồn đã liên kết hồ sơ khác thì kiểm tra ánh xạ và mã hồ sơ. Dòng này
  cần giữ định danh hiện có hoặc sửa đầu vào.
- Giao dịch đã thay đổi thì mở **Xem xung đột** để so sánh bản đang lưu và
  bản nguồn. Có thể giữ bản hiện tại hoặc xác nhận nhận bản nguồn. Nếu bản
  đang lưu đã thay đổi kể từ khi tạo xung đột, cần đồng bộ lại để so sánh.

OWNER và ADMIN thấy giao dịch trong **Khách hàng → Customer 360°**. Thông tin
nguồn giữ tên hệ thống, ID giao dịch ngoài, số tiền và đơn vị tiền gốc.

## Cấu hình nguồn từ máy chủ

Cấp cấu hình qua biến môi trường của **tiến trình API**. JSON dùng khóa workspace
và hồ sơ được chỉ định. Trình duyệt chỉ nhận tên hồ sơ và loại kết nối.
Địa chỉ nguồn và thông tin xác thực do người vận hành máy chủ quản lý.
Tránh dùng một tài khoản cơ sở dữ liệu có quyền ghi cho connector.

```json
{
  "<workspace-uuid>": {
    "sales-api": {
      "kind": "REST",
      "url": "https://api.example.com/customerhub-rows",
      "tokenEnv": "CUSTOMERHUB_CONNECTOR_SALES_TOKEN"
    },
    "ledger": {
      "kind": "DATABASE",
      "databaseUrlEnv": "CUSTOMERHUB_CONNECTOR_LEDGER_DSN",
      "schema": "exports",
      "view": "customerhub_ledger"
    },
    "sheet": {
      "kind": "GOOGLE_SHEETS",
      "spreadsheetId": "<spreadsheet-id>",
      "range": "Sheet1!A1:G501",
      "clientIdEnv": "CUSTOMERHUB_CONNECTOR_GOOGLE_CLIENT_ID",
      "clientSecretEnv": "CUSTOMERHUB_CONNECTOR_GOOGLE_CLIENT_SECRET",
      "refreshTokenEnv": "CUSTOMERHUB_CONNECTOR_GOOGLE_REFRESH_TOKEN"
    }
  }
}
```

Đặt JSON vào `CUSTOMERHUB_INTEGRATION_PROFILES`. Đặt giá trị riêng cho các
biến `CUSTOMERHUB_CONNECTOR_…` mà hồ sơ tham chiếu. REST có thể bỏ
`tokenEnv` đối với API công khai. Sheets có thể thay ba biến OAuth bằng
`tokenEnv` dùng access token còn hiệu lực. Tài khoản Google cần được cấp
quyền đọc bảng tính. [Google Sheets values.get](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get)

Webhook nhận `POST /api/v1/integrations/webhooks/:sourceId` với
`Content-Type: application/json` và header `x-customerhub-webhook-token`.
Xem trường `outcome` trong phản hồi để biết trạng thái đồng bộ. Token cũ hết
hiệu lực khi xoay token trong giao diện. Webhook được giới hạn tần suất.

## Migration và trạng thái kiểm thử

Migration `20261128110000_integration_center` thêm ba bảng cấu hình, lịch sử
và xung đột. Không có backfill. Nếu cần quay lại API trước, giữ schema mới và
dừng lịch đồng bộ đến khi triển khai lại phiên bản hỗ trợ tích hợp.

Đã kiểm tra connector PostgreSQL với truy vấn đọc thật trên DB test. REST và
Google Sheets đã kiểm tra với phản hồi HTTP kiểm soát trong bộ test.
Workspace local cần cấu hình máy chủ và thông tin xác thực để kết nối hệ
thống thực. Dữ liệu kiểm thử được rollback và ngoài workspace người dùng.
