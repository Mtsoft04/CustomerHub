BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TYPE integration_kind AS ENUM ('REST', 'DATABASE', 'GOOGLE_SHEETS', 'FILE', 'WEBHOOK');
CREATE TABLE integration_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  name varchar(120) NOT NULL,
  kind integration_kind NOT NULL,
  profile varchar(60),
  mapping jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  interval_minutes integer,
  next_run_at timestamptz(3),
  lease_token uuid,
  lease_until timestamptz(3),
  webhook_hash char(64),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT integration_source_scope_key UNIQUE (id, workspace_id),
  CONSTRAINT integration_source_profile_key UNIQUE (workspace_id, profile),
  CONSTRAINT integration_source_interval CHECK (interval_minutes IS NULL OR (interval_minutes BETWEEN 5 AND 10080 AND kind IN ('REST', 'DATABASE', 'GOOGLE_SHEETS')))
);
CREATE INDEX integration_source_workspace_idx ON integration_sources(workspace_id, id);
CREATE INDEX integration_source_schedule_idx ON integration_sources(enabled, next_run_at);

CREATE TABLE integration_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  source_id uuid NOT NULL,
  actor_id uuid,
  trigger varchar(20) NOT NULL,
  outcome varchar(20) NOT NULL,
  processed integer NOT NULL DEFAULT 0,
  conflicts integer NOT NULL DEFAULT 0,
  error_code varchar(48),
  started_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at timestamptz(3),
  CONSTRAINT integration_run_scope_key UNIQUE (id, workspace_id),
  CONSTRAINT integration_runs_source_id_workspace_id_fkey FOREIGN KEY (source_id, workspace_id) REFERENCES integration_sources(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX integration_run_history_idx ON integration_runs(workspace_id, source_id, started_at DESC, id DESC);

CREATE TABLE integration_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  run_id uuid NOT NULL,
  row_number integer NOT NULL,
  code varchar(48) NOT NULL,
  incoming jsonb,
  baseline char(64),
  resolution varchar(24),
  resolved_by uuid,
  resolved_at timestamptz(3),
  CONSTRAINT integration_conflict_row_key UNIQUE (run_id, row_number),
  CONSTRAINT integration_conflicts_run_id_workspace_id_fkey FOREIGN KEY (run_id, workspace_id) REFERENCES integration_runs(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX integration_conflict_run_idx ON integration_conflicts(workspace_id, run_id);
COMMIT;
