-- A2: address finder. Houses found at a postcode are kept for 30 days (shared – it's public Royal Mail data, nothing
-- about the engineer or the customer), and each engineer's lookups are counted per day so a bug can't run up a bill.
CREATE TABLE address_cache (
  postcode text PRIMARY KEY,
  addresses jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE address_lookups (
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  day text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (engineer_id, day)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON address_lookups TO app_tenant;
ALTER TABLE address_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE address_lookups FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_address_lookups ON address_lookups USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
