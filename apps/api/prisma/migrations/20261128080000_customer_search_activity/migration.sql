BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE customers
  ADD COLUMN search_name text GENERATED ALWAYS AS (customer_normalized_name(name)) STORED,
  ADD COLUMN search_legal_name text GENERATED ALWAYS AS (customer_normalized_name(legal_name)) STORED,
  ADD COLUMN search_trading_name text GENERATED ALWAYS AS (customer_normalized_name(trading_name)) STORED,
  ADD COLUMN search_phone text GENERATED ALWAYS AS (regexp_replace(phone, '[^0-9]', '', 'g')) STORED;

ALTER TABLE contacts
  ADD COLUMN search_name text GENERATED ALWAYS AS (customer_normalized_name(full_name)) STORED,
  ADD COLUMN search_phone text GENERATED ALWAYS AS (regexp_replace(phone, '[^0-9]', '', 'g')) STORED;

ALTER TYPE activity_type ADD VALUE 'MESSAGE';
ALTER TYPE activity_type ADD VALUE 'VISIT';
ALTER TYPE activity_type ADD VALUE 'FOLLOW_UP';
ALTER TYPE activity_type ADD VALUE 'OTHER';

ALTER TABLE customer_activities
  ADD COLUMN workspace_id uuid,
  ADD COLUMN contact_id uuid,
  ADD COLUMN responsible_id uuid,
  ADD CONSTRAINT customer_activities_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers (id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT customer_activities_contact_id_customer_id_fkey FOREIGN KEY (contact_id, customer_id)
    REFERENCES contacts (id, customer_id) ON DELETE RESTRICT ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT customer_activities_responsible_id_workspace_id_fkey FOREIGN KEY (responsible_id, workspace_id)
    REFERENCES workspace_members (id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT customer_activities_responsible_workspace_check CHECK (responsible_id IS NULL OR workspace_id IS NOT NULL);

CREATE INDEX customer_activities_contact_id_customer_id_idx ON customer_activities (contact_id, customer_id);
CREATE INDEX customer_activities_responsible_id_workspace_id_idx ON customer_activities (responsible_id, workspace_id);
COMMIT;
