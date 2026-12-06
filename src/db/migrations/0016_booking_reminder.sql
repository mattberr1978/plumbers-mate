-- C3: day-before reminder text, sent once per booking (cleared if the booking is moved).
ALTER TABLE bookings ADD COLUMN reminder_sent_at timestamptz;
