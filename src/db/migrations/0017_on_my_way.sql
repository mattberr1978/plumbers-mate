-- C4: remember when the "On my way" text was sent for a booking.
ALTER TABLE bookings ADD COLUMN on_my_way_at timestamptz;
