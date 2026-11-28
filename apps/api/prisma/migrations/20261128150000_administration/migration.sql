BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE workspace_members ADD COLUMN disabled_at timestamptz(3);
ALTER TABLE users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;

CREATE TABLE workspace_admin_settings (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  time_zone varchar(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  api_keys_enabled boolean NOT NULL DEFAULT true,
  security_retention_days integer CHECK (security_retention_days BETWEEN 30 AND 3650),
  notification_retention_days integer CHECK (notification_retention_days BETWEEN 30 AND 3650)
);

CREATE TABLE workspace_role_policies (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  role workspace_role NOT NULL CHECK (role <> 'OWNER'),
  denied text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (workspace_id, role)
);

CREATE TABLE security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  action varchar(48) NOT NULL,
  target_id uuid,
  detail jsonb,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX security_workspace_idx ON security_events(workspace_id, created_at DESC, id DESC);
CREATE INDEX security_actor_idx ON security_events(actor_id, workspace_id, created_at DESC, id DESC);

CREATE TABLE workspace_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  creator_membership_id uuid NOT NULL,
  name varchar(100) NOT NULL,
  prefix varchar(18) NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  scopes text[] NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamptz(3) NOT NULL,
  revoked_at timestamptz(3),
  last_used_at timestamptz(3),
  CONSTRAINT workspace_api_keys_creator_membership_id_workspace_id_fkey
    FOREIGN KEY (creator_membership_id, workspace_id) REFERENCES workspace_members(id, workspace_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX workspace_api_keys_list_idx ON workspace_api_keys(workspace_id, created_at DESC, id DESC);

CREATE TABLE notification_delivery_receipts (
  membership_id uuid NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  event_key varchar(160) NOT NULL,
  PRIMARY KEY (membership_id, event_key)
);
COMMIT;
