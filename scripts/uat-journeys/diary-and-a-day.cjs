// AP2: Diary and a day – the Diary reads like a calendar list (Today, then one group per coming day) in at most two
// phone screens; the busiest coming day fits in a screen and a half, with its map folded and "+ Add a job" at the bottom.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  const was = g.viewportSize();
  await g.setViewportSize({ width: 390, height: 844 });
  const screens = () => g.evaluate(() => Math.round((document.body.scrollHeight / 844) * 100) / 100);

  await g.goto(`${BASE}/inbox/jobs`);
  await wait(g.getByTestId('jobs-today'));
  const diary = await screens();
  const groups = await g.getByTestId('diary-day').count();
  const heading = groups ? (await g.getByTestId('diary-day').first().locator('h2').textContent()) ?? '' : '';
  const sortFolded = (await g.getByTestId('to-sort').count()) === 0 || (await g.getByTestId('to-sort').getAttribute('open')) === null;
  check('DY1', 'Diary: Today, then one group per coming day with its areas in the heading, "Still to sort" folded – in two phone screens or less',
    diary <= 2 && groups >= 1 && /^(Tomorrow|[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2})( · [A-Z]{1,2}\d)?/.test(heading) && sortFolded, JSON.stringify({ diary, groups, heading }));

  // The busiest coming day (by its "N jobs" link).
  const links = await g.getByTestId('day-map-link').evaluateAll((els) => els.map((e) => ({ href: e.getAttribute('href'), n: parseInt(e.textContent ?? '0', 10) })));
  const busiest = links.sort((a, b) => b.n - a.n)[0];
  if (!busiest) { check('DY2', 'A day: one screen and a half, map folded, + Add a job at the bottom', false, 'no busy day'); return; }
  await g.goto(`${BASE}${busiest.href}`);
  await wait(g.getByTestId('round-stops'));
  const day = await screens();
  const total = await g.getByTestId('round-total').innerText();
  const mapFolded = (await g.getByTestId('day-map-fold').count()) === 0 || (await g.getByTestId('day-map-fold').getAttribute('open')) === null;
  const add = g.getByTestId('day-add').getByRole('link', { name: '+ Add a job' });
  const addLast = (await add.count()) === 1 && (await add.boundingBox()).y > (await g.getByTestId('round-stops').boundingBox()).y;
  check('DY2', 'A day: its jobs in order, a one-line summary ("N jobs · about N min driving · home by …"), the map folded, + Add a job at the bottom – in 1.5 screens',
    day <= 1.5 && /^\d+ jobs? · .*\d+ min driving( · home by \d{1,2}(:\d{2})?[ap]m)?$/.test(total) && mapFolded && addLast, JSON.stringify({ href: busiest.href, n: busiest.n, day, total }));
  await g.setViewportSize(was);
};
