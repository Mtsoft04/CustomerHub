BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TYPE sales_stage_kind AS ENUM ('OPEN', 'WON', 'LOST');
CREATE TABLE sales_stages (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  key varchar(60) NOT NULL,
  name varchar(80) NOT NULL,
  kind sales_stage_kind NOT NULL,
  probability integer NOT NULL,
  position integer NOT NULL,
  CONSTRAINT sales_stage_pkey PRIMARY KEY (workspace_id, key),
  CONSTRAINT sales_stage_probability CHECK (
    (kind = 'OPEN' AND probability BETWEEN 0 AND 100) OR
    (kind = 'WON' AND probability = 100) OR (kind = 'LOST' AND probability = 0)
  )
);
CREATE TABLE sales_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  stage_key varchar(60) NOT NULL,
  title varchar(160) NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  currency varchar(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  expected_close_on date,
  notes varchar(2000),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT sales_opportunity_scope_key UNIQUE (id, workspace_id),
  CONSTRAINT sales_opportunities_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sales_opportunities_workspace_id_stage_key_fkey FOREIGN KEY (workspace_id, stage_key)
    REFERENCES sales_stages(workspace_id, key) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX sales_opportunity_board_idx ON sales_opportunities(workspace_id, stage_key, id DESC);
CREATE INDEX sales_opportunity_customer_idx ON sales_opportunities(workspace_id, customer_id);
CREATE TABLE sales_opportunity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  version integer NOT NULL,
  from_stage_key varchar(60),
  to_stage_key varchar(60) NOT NULL,
  occurred_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT sales_event_version_key UNIQUE (opportunity_id, version),
  CONSTRAINT sales_opportunity_events_opportunity_id_workspace_id_fkey FOREIGN KEY (opportunity_id, workspace_id)
    REFERENCES sales_opportunities(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sales_opportunity_events_workspace_id_from_stage_key_fkey FOREIGN KEY (workspace_id, from_stage_key)
    REFERENCES sales_stages(workspace_id, key) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sales_opportunity_events_workspace_id_to_stage_key_fkey FOREIGN KEY (workspace_id, to_stage_key)
    REFERENCES sales_stages(workspace_id, key) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sales_event_distinct_stage CHECK (from_stage_key IS NULL OR from_stage_key <> to_stage_key)
);
COMMIT;
