# Quản trị CustomerHub

Đăng nhập, mở workspace rồi chọn **Quản trị**. Mục **Tài khoản** trên thanh
điều hướng dành cho người dùng quản lý phiên và mật khẩu của chính mình.

## Thành viên và quyền

- **Thêm tài khoản có sẵn** tìm theo email chính xác và cấp vai trò trong
  workspace hiện tại. Tài khoản giữ mật khẩu đang dùng.
- **Tạo tài khoản** tạo một tài khoản mới và hiển thị mật khẩu tạm một lần.
  Chuyển mật khẩu trực tiếp cho người dùng qua kênh riêng. Người dùng phải
  đổi mật khẩu dài ít nhất 15 ký tự trước khi mở dữ liệu. Đổi xong, người
  dùng đăng nhập lại bằng mật khẩu mới.
- **Chỉnh quyền truy cập** đổi vai trò hoặc tạm ngưng thành viên trong
  workspace. Tạm ngưng có hiệu lực với cả phiên đang mở. Tài khoản và các
  hồ sơ đã liên kết được giữ để có thể khôi phục quyền.
- **Vai trò và quyền** cho phép chủ sở hữu tắt quyền có sẵn của ADMIN,
  MEMBER và VIEWER. Bật lại quyền sẽ khôi phục quyền mặc định của vai trò.
  Quyền quản trị của OWNER luôn được giữ. Hệ thống bảo vệ tư cách thành viên
  của chính người đang thực hiện và chủ sở hữu hoạt động cuối cùng.

| Thao tác | ADMIN | OWNER |
| --- | --- | --- |
| Xem thành viên, cấu hình, chính sách vai trò và nhật ký workspace | Có | Có |
| Thêm hoặc tạo tài khoản, đổi vai trò và tạm ngưng thành viên | | Có |
| Sửa thông tin, cấu hình và chính sách vai trò của workspace | | Có |
| Tạo và thu hồi API key | | Có |
| Quản lý thông tin tổ chức hoặc thêm workspace | | Khi sở hữu mọi workspace của tổ chức |

## Tổ chức, workspace và lưu giữ

Chủ sở hữu có thể tạo tổ chức cùng workspace đầu tiên, thêm workspace vào
tổ chức thuộc quyền quản lý và cập nhật tên hoặc slug. Các liên kết sử dụng
ID workspace nên vẫn hoạt động sau khi đổi tên hoặc slug.

Trong **Cấu hình**, có thể chọn múi giờ hiển thị nhật ký, tạm ngưng truy cập
qua API key và lưu thời hạn giữ dữ liệu theo loại.

| Dữ liệu | Phạm vi lưu giữ |
| --- | --- |
| Nhật ký bảo mật workspace | Tính số ngày từ lúc xảy ra sự kiện. |
| Thông báo đã đọc | Tính số ngày từ lúc đánh dấu đã đọc. Email đang chờ xử lý vẫn được giữ. |

Mặc định, thời hạn lưu để trống và dữ liệu được giữ vô thời hạn. Khi đặt từ
30 đến 3.650 ngày, tác vụ máy chủ dọn các bản ghi hết hạn mỗi giờ theo lô.
Hồ sơ CRM, công việc, lịch sử hoạt động khách hàng và nhật ký tài khoản cá
nhân nằm ngoài chính sách này. Hệ thống giữ mã tối thiểu của thông báo đến
hạn đã dọn để cùng sự kiện không xuất hiện lại.

## Tài khoản và nhật ký bảo mật

- **Tài khoản → Phiên đăng nhập** cho biết phiên hiện tại, thời điểm bắt đầu,
  hết hạn và trạng thái. Thu hồi một phiên sẽ chặn phiên đó.
- **Đổi mật khẩu** yêu cầu mật khẩu hiện tại và thu hồi toàn bộ phiên cũ.
- **Nhật ký tài khoản** ghi đăng nhập thành công, đăng xuất, đổi mật khẩu và
  thu hồi phiên. Chỉ tài khoản đó xem được nhật ký và danh sách phiên.
- **Nhật ký bảo mật workspace** ghi các thay đổi về thành viên, cấu hình,
  quyền, tổ chức, workspace và API key. Nhật ký lưu người thực hiện, thời điểm
  và đối tượng thay đổi.

## API key

Trong **Quản trị → API key**, đặt tên, chọn phạm vi và thời hạn từ 1 đến 365
ngày. Sao chép khóa đang hiển thị và lưu giữ riêng. Danh sách chỉ hiện tiền tố,
thời hạn, trạng thái và lần sử dụng gần nhất, được ghi tối đa một lần mỗi giờ.

| Phạm vi | API được phép gọi |
| --- | --- |
| `workspace.read` | `GET /api/v1/machine/workspaces/{workspaceId}` |
| `customers.read` | `GET /api/v1/machine/workspaces/{workspaceId}/customers` |

Gửi khóa qua header `Authorization: Bearer <API_KEY>`. Khóa có hiệu lực trên
workspace đã cấp và phải có phạm vi tương ứng. Khóa ngừng hoạt động khi hết
hạn, bị thu hồi, workspace tắt API key hoặc người tạo không còn là chủ sở hữu
đang hoạt động. Để thay khóa, tạo khóa mới, cập nhật hệ thống tích hợp rồi
thu hồi khóa cũ.

Migration `20261128150000_administration` thêm các bảng cấu hình, chính sách
vai trò, nhật ký bảo mật, API key và dấu giao thông báo. Hai cột bổ sung cho
tài khoản và thành viên giữ hành vi cũ khi chưa cấu hình.
