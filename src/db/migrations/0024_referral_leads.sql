-- L2 (0023): a tradesperson asked to try Plumbers Mate after seeing it through an engineer's link. Matt's admin data,
-- so no tenant policy and no app_tenant grant: engineers only see their own through a server function.
CREATE TABLE referral_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid REFERENCES engineers(id),
  name text NOT NULL,
  phone text NOT NULL,
  trade text NOT NULL,
  postcode text,
  source text NOT NULL DEFAULT 'direct',          -- job_link | website | document | direct
  self_referral boolean NOT NULL DEFAULT false,
  already_user boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new',             -- new | contacted | joined | not_interested
  reward_given_at timestamptz,
  texted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_leads_referrer ON referral_leads (referrer_id, created_at);
CREATE INDEX referral_leads_phone ON referral_leads (phone, created_at);
