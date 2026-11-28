BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TYPE notification_kind AS ENUM ('CUSTOMER_ASSIGNED', 'TASK_DUE', 'WORKFLOW_REMINDER_DUE');
CREATE TYPE notification_email_state AS ENUM ('OFF', 'PENDING', 'SENT', 'FAILED');

CREATE TABLE notification_preferences (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  kind notification_kind NOT NULL,
  in_app boolean NOT NULL DEFAULT true,
  email boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  kind notification_kind NOT NULL,
  event_key varchar(160) NOT NULL,
  title varchar(180) NOT NULL,
  visible boolean NOT NULL,
  read_at timestamptz(3),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  email_state notification_email_state NOT NULL DEFAULT 'OFF',
  email_attempts integer NOT NULL DEFAULT 0,
  email_next_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notification_membership_event_key UNIQUE (membership_id, event_key),
  CONSTRAINT notifications_membership_id_workspace_id_fkey FOREIGN KEY (membership_id, workspace_id)
    REFERENCES workspace_members(id, workspace_id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT notifications_customer_id_workspace_id_fkey FOREIGN KEY (customer_id, workspace_id)
    REFERENCES customers(id, workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX notification_inbox_idx ON notifications(membership_id, visible, created_at DESC, id DESC);
CREATE INDEX notification_unread_idx ON notifications(membership_id, visible, read_at);
CREATE INDEX notification_email_idx ON notifications(email_state, email_next_at, id);
CREATE INDEX notification_customer_idx ON notifications(customer_id, workspace_id);
COMMIT;
