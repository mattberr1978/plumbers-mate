-- Working hours & availability: add the new settings keys to engineers saved before they existed.
UPDATE engineers SET settings = '{"ringThrough": true, "override": null, "away": null}'::jsonb || settings;
