-- J2: jobs Gary adds himself (source 'manual'; source is a text column, no change needed).
-- contact_via: how they got in touch (phone, whatsapp, in_person, recommended, other).
-- customer_id: the saved customer the job is for, so "Customer: …", records and invoices link straight to them.
ALTER TABLE enquiries ADD COLUMN contact_via text;
ALTER TABLE enquiries ADD COLUMN customer_id uuid REFERENCES customers(id);
