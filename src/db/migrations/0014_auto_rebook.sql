-- B4: next year's visit pencilled in from a gas safety or service record. Those bookings come from a record,
-- not an enquiry, so enquiry_id may be empty; status gains 'pencilled' (text column, no change needed).
ALTER TABLE bookings ALTER COLUMN enquiry_id DROP NOT NULL;
ALTER TABLE bookings ADD COLUMN document_id uuid REFERENCES documents(id);
CREATE INDEX bookings_document ON bookings (document_id);
