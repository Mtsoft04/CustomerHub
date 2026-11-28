BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE workspace_admin_settings ADD COLUMN ai_provider_allowed boolean NOT NULL DEFAULT false;
COMMIT;
