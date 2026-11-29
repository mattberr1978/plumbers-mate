CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  booked_date text NOT NULL,          -- London calendar day, YYYY-MM-DD
  slot text NOT NULL,                 -- morning | afternoon | evening | exact
  exact_time text,                    -- HH:mm, only for 'exact'
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'booked',  -- booked | cancelled | done
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_engineer_start ON bookings (engineer_id, start_at);
CREATE INDEX bookings_enquiry ON bookings (enquiry_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON bookings TO app_tenant;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bookings ON bookings USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
