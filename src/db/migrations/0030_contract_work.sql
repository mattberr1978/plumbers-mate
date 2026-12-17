-- CW (0030): contract work. A contract is who sends Gary lists and pays him per visit (e.g. a heating contractor
-- working for the council), with its rates and CIS. Route day lists can belong to one; each finished stop is priced.
-- Payments received are logged per week so a short payment shows. Tenant names are never stored for contract stops.
CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  name text NOT NULL,
  cis_rate integer NOT NULL DEFAULT 20,       -- % taken off labour: 20 registered, 30 not registered, 0 gross
  rates jsonb NOT NULL DEFAULT '{}',          -- pence per visit: {"lgsr":2400,"service":2400,"repair":6150,"other":0,"noAccess":0}
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contracts_engineer ON contracts (engineer_id, active, name);

ALTER TABLE route_days ADD COLUMN contract_id uuid REFERENCES contracts(id);
ALTER TABLE route_stops ADD COLUMN job_type text NOT NULL DEFAULT 'lgsr';   -- lgsr | service | repair | other
ALTER TABLE route_stops ADD COLUMN pay_pence integer;                       -- set when finished, from the contract's rates

CREATE TABLE contract_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engineer_id uuid NOT NULL REFERENCES engineers(id),
  contract_id uuid NOT NULL REFERENCES contracts(id),
  week_start text NOT NULL,                   -- Monday of the week the work was done, YYYY-MM-DD
  amount_pence integer NOT NULL,              -- what actually arrived (after CIS)
  received_on text NOT NULL,                  -- YYYY-MM-DD
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contract_payments_week ON contract_payments (engineer_id, contract_id, week_start);

GRANT SELECT, INSERT, UPDATE, DELETE ON contracts TO app_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON contract_payments TO app_tenant;
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contracts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_contracts ON contracts USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
ALTER TABLE contract_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_contract_payments ON contract_payments USING (engineer_id = current_setting('app.engineer_id', true)::uuid) WITH CHECK (engineer_id = current_setting('app.engineer_id', true)::uuid);
