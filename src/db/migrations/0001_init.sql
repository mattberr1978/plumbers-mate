CREATE TABLE engineers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  business_name text NOT NULL,
  gas_safe_number text NOT NULL,
  business_number text NOT NULL UNIQUE,
  mobile_number text NOT NULL,
  base_postcode text NOT NULL,
  domain text UNIQUE,
  settings jsonb NOT NULL,
  branding jsonb NOT NULL,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  source text NOT NULL,
  job_type text,
  urgency integer NOT NULL,
  customer_name text,
  customer_phone text,
  phone_kind text NOT NULL,
  postcode text,
  outcode text,
  area_name text,
  travel_minutes integer,
  transcript text,
  recording_key text,
  install_token text NOT NULL UNIQUE,
  install_answers jsonb,
  photo_keys text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open',
  outcome text,
  snoozed_until timestamptz,
  callback_at timestamptz,
  ack_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enquiries_engineer_phone ON enquiries (engineer_id, customer_phone, created_at);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid REFERENCES enquiries(id),
  direction text NOT NULL,
  kind text NOT NULL,
  to_number text NOT NULL,
  from_number text NOT NULL,
  body text NOT NULL,
  provider_sid text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE call_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid REFERENCES enquiries(id),
  call_sid text NOT NULL UNIQUE,
  kind text NOT NULL,
  answered_live boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE processed_events (
  sid text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE opt_outs (
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  phone text NOT NULL,
  PRIMARY KEY (engineer_id, phone)
);

CREATE TABLE login_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false
);

CREATE TABLE sim_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Tenant isolation: tenant queries run as app_tenant (non-superuser) with app.engineer_id set.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant') THEN
    CREATE ROLE app_tenant NOLOGIN;
  END IF;
END $$;
GRANT SELECT ON engineers TO app_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON enquiries, messages, call_logs, opt_outs TO app_tenant;

ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiries FORCE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE opt_outs ENABLE ROW LEVEL SECURITY;
ALTER TABLE opt_outs FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_enquiries ON enquiries USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
CREATE POLICY tenant_messages ON messages USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
CREATE POLICY tenant_call_logs ON call_logs USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
CREATE POLICY tenant_opt_outs ON opt_outs USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
