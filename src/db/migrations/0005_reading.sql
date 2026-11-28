-- Voicemail reader: what the reader pulled out of each enquiry's text.
ALTER TABLE enquiries ADD COLUMN address text;
ALTER TABLE enquiries ADD COLUMN summary text;
ALTER TABLE enquiries ADD COLUMN boiler_make text;
ALTER TABLE enquiries ADD COLUMN flags text[] NOT NULL DEFAULT '{}';
