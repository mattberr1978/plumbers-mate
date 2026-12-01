-- Business details (printed on every certificate and invoice) and the document store.
CREATE TABLE business_details (
  engineer_id uuid PRIMARY KEY REFERENCES engineers(id),
  details jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  type text NOT NULL,
  number text NOT NULL,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  property_address text,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft',      -- draft | sent | void
  share_token text UNIQUE,                    -- private link; null = no link / revoked
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  voided_at timestamptz,
  keep_until timestamptz NOT NULL,            -- never remove before this (3 years)
  UNIQUE (engineer_id, number)
);
CREATE INDEX documents_engineer_created ON documents (engineer_id, created_at DESC);

-- Documents are never hard-deleted by the app: no DELETE for the tenant role.
GRANT SELECT, INSERT, UPDATE, DELETE ON business_details TO app_tenant;
GRANT SELECT, INSERT, UPDATE ON documents TO app_tenant;
ALTER TABLE business_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_details FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_business_details ON business_details USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_documents ON documents USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
