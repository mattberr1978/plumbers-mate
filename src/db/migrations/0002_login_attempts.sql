ALTER TABLE login_codes ADD COLUMN attempts integer NOT NULL DEFAULT 0;
ALTER TABLE login_codes ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
