-- Z2: fault finder. One row per fault find Gary runs on site (from a job, or on its own from Paperwork).
-- state: the KT answers, tests and fix (src/domain/kt.ts FaultFindState).
-- make_model_key + confirmed_cause: his own history of confirmed fixes per make and model ("last 2 times on a Greenstar 30i: blocked condensate").
CREATE TABLE fault_finds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid REFERENCES enquiries(id),
  make_model text,
  make_model_key text,
  fault_code text,
  state jsonb NOT NULL,
  status text NOT NULL DEFAULT 'open',
  confirmed_cause_id text,
  confirmed_cause text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fault_finds_enquiry ON fault_finds (enquiry_id);
CREATE INDEX fault_finds_history ON fault_finds (engineer_id, make_model_key) WHERE confirmed_cause IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON fault_finds TO app_tenant;
ALTER TABLE fault_finds ENABLE ROW LEVEL SECURITY;
ALTER TABLE fault_finds FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_fault_finds ON fault_finds USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
