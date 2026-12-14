-- SR5: a round day's driving route along the roads (OpenRouteService Directions), kept 30 days. Keyed by the day's
-- postcodes in visiting order ("SE12 8AA>SE9 1QP>…"), so a new order is a new route. Raw road minutes per leg
-- (London traffic is added when read) and the road line as [lng, lat] pairs. Shared like drive_minutes: postcodes
-- and map points only, nothing about the engineer or customer.
CREATE TABLE day_routes (
  route_key text PRIMARY KEY,
  leg_minutes jsonb NOT NULL,
  line jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
