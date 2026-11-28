BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TYPE workflow_trigger AS ENUM ('CUSTOMER_CREATED', 'CUSTOMER_STATUS_CHANGED', 'SALES_STAGE_CHANGED', 'MANUAL');
CREATE TYPE workflow_state AS ENUM ('QUEUED', 'SUCCEEDED', 'SKIPPED', 'FAILED');

CREATE TABLE workflow_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_id uuid NOT NULL,
  name varchar(100) NOT NULL,
  trigger workflow_trigger NOT NULL,
  conditions jsonb NOT NULL,
  actions jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT workflow_rule_scope_key UNIQUE (id, workspace_id)
);
CREATE INDEX workflow_rule_dispatch_idx ON workflow_rules(workspace_id, trigger, enabled);

CREATE TABLE workflow_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  rule_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  event_key varchar(140) NOT NULL,
  snapshot jsonb NOT NULL,
  state workflow_state NOT NULL DEFAULT 'QUEUED',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  outcome varchar(48),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at timestamptz(3),
  CONSTRAINT workflow_run_scope_key UNIQUE (id, workspace_id),
  CONSTRAINT workflow_run_event_key UNIQUE (rule_id, event_key),
  CONSTRAINT workflow_runs_rule_id_workspace_id_fkey FOREIGN KEY (rule_id, workspace_id)
    REFERENCES workflow_rules(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT workflow_runs_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX workflow_run_due_idx ON workflow_runs(state, next_attempt_at, id);
CREATE INDEX workflow_run_history_idx ON workflow_runs(workspace_id, created_at DESC, id DESC);

CREATE TABLE workflow_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  run_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  step integer NOT NULL,
  title varchar(160) NOT NULL,
  due_at timestamptz(3) NOT NULL,
  completed_at timestamptz(3),
  CONSTRAINT workflow_reminder_run_step_key UNIQUE (run_id, step),
  CONSTRAINT workflow_reminders_run_id_workspace_id_fkey FOREIGN KEY (run_id, workspace_id)
    REFERENCES workflow_runs(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT workflow_reminders_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX workflow_reminder_due_idx ON workflow_reminders(workspace_id, completed_at, due_at, id);
CREATE INDEX workflow_reminder_customer_idx ON workflow_reminders(workspace_id, customer_id);
COMMIT;
