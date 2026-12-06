-- D2: when Gary shared a document from his phone's share sheet or email app (null = not shared this way).
ALTER TABLE documents ADD COLUMN shared_at timestamptz;
