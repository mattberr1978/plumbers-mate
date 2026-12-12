-- SR2: offer the round slot by text. A reminder row can now be an offer ('offered' → 'choosing' / 'unanswered' / 'replied'),
-- with one nudge, the two other days offered after OTHER, and a group key so a landlord's properties share one text.
-- The table already has row-level security (0011); new columns are covered by the same policy.
ALTER TABLE cert_reminders ADD COLUMN nudged_at timestamptz;
ALTER TABLE cert_reminders ADD COLUMN choices jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cert_reminders ADD COLUMN group_key text;
CREATE INDEX cert_reminders_group ON cert_reminders (engineer_id, group_key);
