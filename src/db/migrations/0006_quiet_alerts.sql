-- Gary only wants gas-smell texts straight away; no-heat calls wait for the summary.
UPDATE engineers SET settings = jsonb_set(settings, '{urgentAlert}', 'false'::jsonb);
