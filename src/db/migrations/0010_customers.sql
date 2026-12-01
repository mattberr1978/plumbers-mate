-- Customers and their properties (for certificates and invoices).
CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  name text NOT NULL,
  phone text,
  email text,
  billing_address text,
  billing_postcode text,
  enquiry_id uuid REFERENCES enquiries(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_engineer_name ON customers (engineer_id, name);

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  customer_id uuid NOT NULL REFERENCES customers(id),
  address text NOT NULL,
  postcode text,
  tenant_name text,
  tenant_phone text,
  rented boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX properties_customer ON properties (customer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON customers, properties TO app_tenant;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_customers ON customers USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_properties ON properties USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
