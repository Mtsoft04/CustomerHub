BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TYPE customer_relationship_kind AS ENUM ('RELATED', 'PARTNER', 'REFERS');

CREATE TABLE customer_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  origin_id uuid NOT NULL,
  target_id uuid NOT NULL,
  kind customer_relationship_kind NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at timestamptz(3),
  CONSTRAINT customer_relationship_pair_key UNIQUE (workspace_id, origin_id, target_id, kind),
  CONSTRAINT customer_relationship_origin_id_workspace_id_fkey FOREIGN KEY (origin_id, workspace_id) REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT customer_relationship_target_id_workspace_id_fkey FOREIGN KEY (target_id, workspace_id) REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT customer_relationship_kind_direction CHECK (origin_id <> target_id AND (kind = 'REFERS' OR origin_id < target_id))
);
CREATE INDEX customer_relationship_target_idx ON customer_relationships (workspace_id, target_id, id);
CREATE INDEX customer_relationship_origin_idx ON customer_relationships (workspace_id, origin_id, id);

CREATE TABLE customer_external_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  source_key varchar(80) NOT NULL,
  source_label varchar(120) NOT NULL,
  external_customer_id varchar(200) NOT NULL,
  synced_at timestamptz(3) NOT NULL,
  CONSTRAINT customer_external_identity_scope_key UNIQUE (id, workspace_id),
  CONSTRAINT customer_external_identity_source_key UNIQUE (workspace_id, source_key, external_customer_id),
  CONSTRAINT customer_external_identities_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX customer_external_identity_customer_idx ON customer_external_identities (workspace_id, customer_id);

CREATE TABLE customer_external_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  identity_id uuid NOT NULL,
  external_transaction_id varchar(200) NOT NULL,
  label varchar(160) NOT NULL,
  occurred_at timestamptz(3) NOT NULL,
  amount numeric(20, 4),
  currency varchar(3),
  CONSTRAINT customer_external_transaction_source_key UNIQUE (identity_id, external_transaction_id),
  CONSTRAINT customer_external_transactions_identity_id_workspace_id_fkey FOREIGN KEY (identity_id, workspace_id)
    REFERENCES customer_external_identities(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT customer_external_transaction_currency CHECK ((amount IS NULL AND currency IS NULL) OR
    (amount IS NOT NULL AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'))
);
CREATE INDEX customer_external_transaction_timeline_idx ON customer_external_transactions (identity_id, workspace_id, occurred_at DESC, id);

COMMIT;
