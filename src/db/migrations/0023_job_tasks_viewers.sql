-- L4 (0023): tasks on a job (Gary's or a guest trade's) and read-only stakeholder links.
CREATE TABLE job_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  title text NOT NULL,
  guest_id uuid REFERENCES job_guests(id),      -- null = Gary's own (or unassigned after a guest was removed)
  unassigned_from text,                          -- name of the guest who was removed with this task open
  done_at timestamptz,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_tasks_enquiry ON job_tasks (engineer_id, enquiry_id, position);

CREATE TABLE job_viewers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  role text NOT NULL,
  name text NOT NULL,
  phone text,
  email text,
  token text NOT NULL UNIQUE,                    -- the viewer's private link; the credential
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_viewers_enquiry ON job_viewers (engineer_id, enquiry_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON job_tasks TO app_tenant;
GRANT SELECT, INSERT, UPDATE ON job_viewers TO app_tenant;
ALTER TABLE job_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_job_tasks ON job_tasks USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE job_viewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_viewers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_job_viewers ON job_viewers USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
