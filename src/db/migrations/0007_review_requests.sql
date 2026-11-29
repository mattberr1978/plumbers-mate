-- One row per customer phone number per engineer, ever: that is what stops a second review request.
CREATE TABLE review_requests (
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  phone text NOT NULL,
  enquiry_id uuid REFERENCES enquiries(id),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (engineer_id, phone)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON review_requests TO app_tenant;
ALTER TABLE review_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_review_requests ON review_requests USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
