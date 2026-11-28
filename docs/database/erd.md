# Sơ đồ quan hệ dữ liệu

```mermaid
erDiagram
    organizations ||--o{ workspaces : contains
    workspaces ||--o{ workspace_members : has
    users ||--o{ workspace_members : joins
    users ||--o{ auth_sessions : holds
    workspaces ||--o{ customers : owns
    customers ||--o{ contacts : has
    customers ||--o{ customer_activities : logs
    users ||--o{ customer_activities : authors

    organizations {
        uuid id PK
        text name
        text slug UK
    }
    workspaces {
        uuid id PK
        uuid organization_id FK
        text name
        text slug
    }
    users {
        uuid id PK
        text email UK
        text display_name
        user_status status
    }
    auth_sessions {
        uuid id PK
        uuid user_id FK
        char token_hash UK
        int auth_version
        timestamptz expires_at
        timestamptz revoked_at
    }
    workspace_members {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        workspace_role role
    }
    customers {
        uuid id PK
        uuid workspace_id FK
        text code
        text name
        customer_type type
        customer_status status
        timestamptz deleted_at
    }
    customer_activities {
        uuid id PK
        uuid customer_id FK
        uuid author_id FK
        activity_type type
        text subject
        timestamptz occurred_at
        timestamptz deleted_at
    }
    contacts {
        uuid id PK
        uuid customer_id FK
        text full_name
        boolean is_primary
        timestamptz deleted_at
    }
```

Một workspace thuộc đúng một organization. Một membership liên kết đúng
một user với một workspace và giữ vai trò tại workspace đó. Một customer
thuộc đúng một workspace. Một contact thuộc đúng một customer.

Xem [schema](schema.md) để tra trường tùy chọn, khóa duy nhất tổ hợp và index.
