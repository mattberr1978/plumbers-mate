// "+ Add a job" on a day: pick who it's for – a job waiting in the inbox (booked straight onto that day), a new
// customer, a recent customer, or anyone by letter or search – on one short page.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await g.goto(`${BASE}/inbox/jobs/day/${day}`);
  await g.getByTestId('day-add').getByRole('link', { name: '+ Add a job' }).click();
  const page = await wait(g.getByTestId('add-new-customer'));
  const inboxRows = await g.getByTestId('add-from-inbox').locator('a').count();
  const recentRows = await g.getByTestId('add-recent-customers').locator('a').count();
  const bar = await g.evaluate(() => { const n = document.querySelector('[data-testid=add-letter-bar]'); return n ? { live: n.querySelectorAll('a').length, grey: n.querySelectorAll('[data-empty]').length } : null; });
  const closedList = await g.getByTestId('add-pick-customer').count();
  const screens = await g.evaluate(() => document.body.scrollHeight / window.innerHeight);
  check('AJ1', 'Add a job from a day: + New customer, up to 3 inbox jobs, up to 8 recent customers, a letter bar – and no long list, under 2 screens',
    page && inboxRows > 0 && inboxRows <= 3 && recentRows > 0 && recentRows <= 8 && !!bar && bar.live > 0 && bar.grey > 0 && closedList === 0 && screens < 2,
    JSON.stringify({ page, inboxRows, recentRows, bar, closedList, screens }));

  // Tapping a letter opens just that letter's customers, under the bar.
  const letter = g.getByTestId('add-letter-bar').locator('a').first();
  const l = (await letter.textContent()).trim();
  await letter.click();
  await wait(g.getByTestId('add-pick-customer'));
  const names = await g.getByTestId('add-pick-customer').locator('b').allTextContents();
  const current = await g.getByTestId('add-letter-bar').locator('[aria-current]').textContent().catch(() => '');
  check('AJ4', 'Tap a letter → only that letter\'s customers, the letter shown as picked', names.length > 0 && names.every((n) => n.trim().toUpperCase().startsWith(l)) && current.trim() === l, JSON.stringify({ l, names, current }));

  // Search still finds anyone.
  await g.goto(`${BASE}/inbox/jobs/day/${day}/add?q=${encodeURIComponent(names[0].split(' ')[0])}`);
  const hits = await g.getByTestId('add-pick-customer').locator('a').count();
  check('AJ5', 'Search on Add a job finds the customer', hits > 0, JSON.stringify({ hits }));
  await g.goto(`${BASE}/inbox/jobs/day/${day}/add`);

  // An inbox job → its Book it page with that day already picked (no Best fits list to scroll past).
  await g.getByTestId('add-from-inbox').locator('a').first().click();
  await wait(g.getByText('Which day?'));
  const pickedDay = await g.evaluate(() => [...document.querySelectorAll('input[name=date]')].find((x) => x.checked)?.value ?? document.querySelector('input[name=laterDate]')?.value ?? '');
  check('AJ2', 'Tap an inbox job → Book it with that day picked, Best fits hidden', pickedDay === day && (await g.getByTestId('suggestions').count()) === 0, JSON.stringify({ pickedDay, day }));

  // + New customer → a short New job form for that day (no day chips, no search).
  await g.goto(`${BASE}/inbox/jobs/day/${day}/add`);
  await g.getByTestId('add-new-customer').click();
  const form = await wait(g.getByTestId('new-customer'));
  const short = (await g.getByTestId('when-day').count()) === 1 && (await g.getByRole('search').count()) === 0;
  const height = await g.evaluate(() => document.body.scrollHeight);
  check('AJ3', '+ New customer → New job for that day: the day is set, extras folded away, about two screens at most', form && short && height < 2100, JSON.stringify({ form, short, height }));
};
