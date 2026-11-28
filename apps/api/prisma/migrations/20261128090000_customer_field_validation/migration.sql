BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE custom_field_definitions ADD COLUMN validation jsonb;
ALTER TABLE custom_field_definitions ADD CONSTRAINT custom_field_validation_is_object
  CHECK (validation IS NULL OR jsonb_typeof(validation) = 'object');

CREATE INDEX customer_import_jobs_history_idx ON customer_import_jobs (workspace_id, created_at DESC, id DESC);

COMMIT;
