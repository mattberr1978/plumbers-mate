-- Z1: remote troubleshooting. The guide's answers and outcome, kept on the enquiry as a timeline:
-- { "startedAt": iso, "answers": [{ "step", "answer", "at" }], "outcome": { "kind", "note", "ruledOut", "at" } | null }.
-- Texts sent during it are ordinary messages (kind 'troubleshoot').
ALTER TABLE enquiries ADD COLUMN troubleshoot jsonb;
