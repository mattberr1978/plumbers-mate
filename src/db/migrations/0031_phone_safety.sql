-- T1: real phones. sms_log counts texts for the daily limits (rows are deleted after a week). No message bodies.
-- sender = the engineer's id, or 'platform' for texts from Matt's own number. The tenant role gets no access at all.
CREATE TABLE sms_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender text NOT NULL,
  day text NOT NULL,                          -- London date, YYYY-MM-DD
  lane text NOT NULL,                         -- normal | login | urgent
  to_phone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sms_log_day ON sms_log (sender, day, lane);

-- While the app is ringing the engineer for a call: who from and since when. Spots a call his own phone diverts back.
ALTER TABLE call_logs ADD COLUMN caller text;
ALTER TABLE call_logs ADD COLUMN ringing_since timestamptz;
