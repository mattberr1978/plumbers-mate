-- RD (0029): Route day – a day's list of addresses (often 15–40, from a contractor) with AM/PM windows, worked
-- through in a sensible order: done, no access (with photos) or later.
CREATE TABLE route_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  day text NOT NULL,                          -- YYYY-MM-DD (London)
  title text NOT NULL DEFAULT '',
  start_postcode text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX route_days_engineer ON route_days (engineer_id, day DESC, created_at DESC);

CREATE TABLE route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  day_id uuid NOT NULL REFERENCES route_days(id) ON DELETE CASCADE,
  position integer NOT NULL,
  ref text,                                   -- the job number on the list, if it had one
  address text NOT NULL,
  postcode text,
  slot text NOT NULL,                         -- 'am' (9–1), 'pm' (1–6) or 'any'
  status text NOT NULL DEFAULT 'todo',        -- todo | done | no_access | later
  reason text,                                -- no access: no_answer | card_left | refused | wrong_address | other
  note text,
  photo_keys text[] NOT NULL DEFAULT '{}',
  finished_at timestamptz
);
CREATE INDEX route_stops_day ON route_stops (engineer_id, day_id, position);

GRANT SELECT, INSERT, UPDATE, DELETE ON route_days TO app_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON route_stops TO app_tenant;
ALTER TABLE route_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_days FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_route_days ON route_days USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE route_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_stops FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_route_stops ON route_stops USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
