-- Certificate due reminders (R4): one text per gas safety record, and what came of it.
CREATE TABLE cert_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  document_id uuid NOT NULL UNIQUE REFERENCES documents(id),
  phone text NOT NULL,
  property_address text NOT NULL,
  due_date text NOT NULL,
  status text NOT NULL DEFAULT 'sent',
  enquiry_id uuid REFERENCES enquiries(id),
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cert_reminders_phone ON cert_reminders (engineer_id, phone);
GRANT SELECT, INSERT, UPDATE, DELETE ON cert_reminders TO app_tenant;
ALTER TABLE cert_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE cert_reminders FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_cert_reminders ON cert_reminders USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
