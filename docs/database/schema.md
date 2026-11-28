# Schema CustomerHub

| Prisma | Bảng PostgreSQL | Cột nghiệp vụ và ràng buộc |
| --- | --- | --- |
| `Organization` | `organizations` | `name`, `slug` duy nhất |
| `Workspace` | `workspaces` | `organization_id`, `name`, `slug` duy nhất trong organization |
| `User` | `users` | `email` duy nhất, `display_name`, `avatar_url` tùy chọn, `status` |
| `AuthSession` | `auth_sessions` | `user_id`, `token_hash` duy nhất, `auth_version`, `created_at`, `expires_at`, `revoked_at` |
| `WorkspaceMember` | `workspace_members` | `workspace_id`, `user_id`, `role`. Mỗi cặp workspace và user có tối đa một membership |
| `Customer` | `customers` | `workspace_id`, `code` duy nhất trong workspace, `name`, `type`, `status`, `email`, `phone`, `tax_code`, `website`, `address`, `description`, `deleted_at` |
| `Contact` | `contacts` | `customer_id`, `full_name`, `email`, `phone`, `position`, `is_primary`, `deleted_at` |
| `CustomerActivity` | `customer_activities` | `customer_id`, `author_id`, `type`, `subject`, `notes`, `occurred_at`, `deleted_at` |

Mỗi bảng có khóa chính UUID tạo ở PostgreSQL bằng `gen_random_uuid()`.
Sáu bảng nghiệp vụ ban đầu có `created_at` và `updated_at` kiểu `timestamptz(3)`.
`users` còn có `password_hash` tùy chọn và `auth_version`. Bảng phiên xác
thực có các mốc tạo, hết hạn và thu hồi. Prisma cập nhật
`updated_at` khi ghi qua client. SQL ghi trực tiếp cần đặt trường này khi
cập nhật bản ghi. API xuất timestamp ISO-8601 UTC. Các trường liên hệ, ghi
chú và thời điểm xóa mềm của customer và contact đều cho phép NULL.

- User status gồm `ACTIVE`, `INACTIVE`, `SUSPENDED`.
- Workspace role gồm `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`.
- Customer type gồm `INDIVIDUAL`, `COMPANY`.
- Customer status gồm `LEAD`, `ACTIVE`, `INACTIVE`, `ARCHIVED`.
- Activity type gồm `NOTE`, `CALL`, `EMAIL`, `MEETING`.

Customer có index theo `(workspace_id, status)` và `(workspace_id, name)`.
Unique index trên `(workspace_id, code)` cũng hỗ trợ lọc theo workspace.
Các khóa ngoại còn lại được bao phủ bởi cột đầu của unique index hoặc bởi
index riêng. Xóa mềm giữ nguyên khóa và mã customer, nên mã vẫn được dành
cho bản ghi đã xóa. `is_primary` đánh dấu liên hệ chính. PostgreSQL giới hạn một
liên hệ chính chưa bị xóa mềm cho mỗi khách hàng.

Nguồn đầy đủ là [Prisma schema](../../apps/api/prisma/schema.prisma).
