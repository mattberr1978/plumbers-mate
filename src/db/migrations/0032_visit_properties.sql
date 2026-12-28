-- C7: several properties, one visit (landlords). The landlord's other properties on the same booking,
-- copied when booked: [{ "propertyId", "address", "postcode" }]. Empty = just the job's own address.
ALTER TABLE bookings ADD COLUMN extra_properties jsonb NOT NULL DEFAULT '[]'::jsonb;
