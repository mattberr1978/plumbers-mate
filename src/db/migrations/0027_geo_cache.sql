-- SR3: round map and driving times. Map points for postcodes (kept a year) and road minutes between postcodes
-- (kept 90 days). Shared caches like address_cache: public postcode data only, nothing about the engineer or customer.
CREATE TABLE geo_points (
  postcode text PRIMARY KEY,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE drive_minutes (
  from_postcode text NOT NULL,
  to_postcode text NOT NULL,
  minutes integer NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_postcode, to_postcode)
);
