# ERD quản lý khách hàng

```mermaid
erDiagram
    ORGANIZATION ||--o{ WORKSPACE : groups
    WORKSPACE ||--o{ WORKSPACE_MEMBER : authorizes
    USER ||--o{ WORKSPACE_MEMBER : joins
    WORKSPACE ||--o{ CUSTOMER : owns
    WORKSPACE_MEMBER o|--o{ CUSTOMER : assigned_to
    CUSTOMER ||--o{ CONTACT : has
    CUSTOMER ||--o{ CUSTOMER_ACTIVITY : logs
    CONTACT o|--o{ CUSTOMER_ACTIVITY : participates
    WORKSPACE_MEMBER o|--o{ CUSTOMER_ACTIVITY : responsible
    CUSTOMER ||--o{ CUSTOMER_NOTE : records
    CUSTOMER ||--o{ CUSTOMER_TASK : tracks
    CONTACT o|--o{ CUSTOMER_TASK : relates_to
    WORKSPACE_MEMBER o|--o{ CUSTOMER_TASK : handles
    CUSTOMER ||--o{ CUSTOMER_ATTACHMENT : stores_metadata
    CUSTOMER ||--o{ CLASSIFICATION_ASSIGNMENT : labeled_by
    CUSTOMER_CLASSIFICATION ||--o{ CLASSIFICATION_ASSIGNMENT : categorizes
    WORKSPACE ||--o{ CUSTOMER_CLASSIFICATION : configures
    WORKSPACE ||--o{ CUSTOM_FIELD_DEFINITION : configures
    CUSTOMER ||--o{ CUSTOM_FIELD_VALUE : sets
    CUSTOM_FIELD_DEFINITION ||--o{ CUSTOM_FIELD_VALUE : validates
    WORKSPACE ||--o{ AUDIT_LOG : audits
    WORKSPACE ||--o{ CUSTOMER_IMPORT_JOB : imports
    WORKSPACE ||--o{ CUSTOMER_SAVED_VIEW : stores_filters
    CUSTOMER ||--o{ CUSTOMER_MERGE_RECORD : survives
    CUSTOMER ||--o| CUSTOMER_MERGE_RECORD : is_source_of
```

`AuditLog.customerId` là định danh sự kiện và có thể trống cho sự kiện cấp workspace.
Các mã khách hàng và mã phân loại được bảo lưu trong workspace. Nguồn đang gán có
tối đa một mục trên mỗi khách hàng. Khóa ngoại ghép scope liên kết owner, task,
phân loại, trường tùy chỉnh và gộp với đúng workspace. Liên kết contact của activity
được kiểm tra lúc commit để có thể chuyển cả hai bản ghi trong giao dịch gộp.

Hồ sơ được gộp có `deletedAt` và `mergedIntoId`. Dữ liệu nguồn và audit trước đây
vẫn được lưu. [Schema Prisma](../../apps/api/prisma/schema.prisma)
