-- L1 (0020): another trade (builder, electrician...) on one of Gary's jobs, by private link. No account needed.
CREATE TABLE job_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  name text NOT NULL,
  trade text NOT NULL,
  phone text,
  token text NOT NULL UNIQUE,                   -- the guest's private link; the credential
  note text NOT NULL DEFAULT '',
  photo_keys text[] NOT NULL DEFAULT '{}',      -- the job photos Gary chose to share
  show_all boolean NOT NULL DEFAULT false,      -- may see other trades' updates
  done_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_guests_enquiry ON job_guests (engineer_id, enquiry_id);

-- Updates on the job from a guest, or from Gary (guest_id null).
CREATE TABLE job_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  guest_id uuid REFERENCES job_guests(id),
  text text NOT NULL DEFAULT '',
  photo_keys text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_updates_enquiry ON job_updates (engineer_id, enquiry_id, created_at);

GRANT SELECT, INSERT, UPDATE ON job_guests, job_updates TO app_tenant;
ALTER TABLE job_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_guests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_job_guests ON job_guests USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE job_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_updates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_job_updates ON job_updates USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
