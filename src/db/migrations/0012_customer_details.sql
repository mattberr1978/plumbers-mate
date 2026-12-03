-- C8: customers that fit the trade. Who they are, first name and surname in separate boxes, and addresses in
-- four boxes (house number and street · line 2 · town · postcode). The existing one-line addresses stay where they
-- are and become line 1 (customers.billing_address, properties.address), so nothing is lost.
ALTER TABLE customers ADD COLUMN kind text NOT NULL DEFAULT 'homeowner';
ALTER TABLE customers ADD COLUMN first_name text;
ALTER TABLE customers ADD COLUMN surname text;
ALTER TABLE customers ADD COLUMN company_name text;
ALTER TABLE customers ADD COLUMN landlord_name text;
ALTER TABLE customers ADD COLUMN billing_line2 text;
ALTER TABLE customers ADD COLUMN billing_town text;
ALTER TABLE properties ADD COLUMN line2 text;
ALTER TABLE properties ADD COLUMN town text;

-- Old names: the last word becomes the surname, the rest the first name (Gary can change them).
UPDATE customers SET
  first_name = CASE WHEN btrim(name) ~ '\s' THEN regexp_replace(btrim(name), '\s+\S+$', '') ELSE btrim(name) END,
  surname = CASE WHEN btrim(name) ~ '\s' THEN regexp_replace(btrim(name), '^.*\s', '') ELSE NULL END;
-- Anyone with a rented property is a landlord.
UPDATE customers c SET kind = 'landlord' WHERE EXISTS (SELECT 1 FROM properties p WHERE p.customer_id = c.id AND p.rented);
