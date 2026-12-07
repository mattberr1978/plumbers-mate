-- L3: works orders, surveys and materials lists Gary adds (PDF, photos or pasted text), and what was read from them.
-- read: one entry per works order found; job_ids: the job made from each entry (same position, null until made).
CREATE TABLE surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  file_keys text[] NOT NULL DEFAULT '{}',
  text text,
  read jsonb NOT NULL DEFAULT '[]'::jsonb,
  job_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'new',          -- new | job_created | dismissed
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX surveys_engineer_created ON surveys (engineer_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON surveys TO app_tenant;
ALTER TABLE surveys ENABLE ROW LEVEL SECURITY;
ALTER TABLE surveys FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_surveys ON surveys USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);

-- A job made from a works order keeps the client's order number, the works list, the materials (with Gary's ticks)
-- and the date the client wants it done by.
ALTER TABLE enquiries ADD COLUMN order_ref text;
ALTER TABLE enquiries ADD COLUMN order_priority text;         -- emergency | urgent | routine (as the client put it)
ALTER TABLE enquiries ADD COLUMN target_date text;            -- London calendar day, YYYY-MM-DD
ALTER TABLE enquiries ADD COLUMN works jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE enquiries ADD COLUMN materials jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX enquiries_order_ref ON enquiries (engineer_id, lower(order_ref)) WHERE order_ref IS NOT NULL;
