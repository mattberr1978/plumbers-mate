// "+ Add a job" on a day: pick who it's for – a job waiting in the inbox (booked straight onto that day), a new
// customer, or anyone from the full A–Z list – on one short page.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await g.goto(`${BASE}/inbox/jobs/day/${day}`);
  await g.getByTestId('day-add').getByRole('link', { name: '+ Add a job' }).click();
  const page = await wait(g.getByTestId('add-new-customer'));
  const inboxRows = await g.getByTestId('add-from-inbox').locator('a').count();
  const customerRows = await g.getByTestId('add-pick-customer').locator('a').count();
  check('AJ1', 'Add a job from a day: + New customer, jobs waiting in the inbox, and every customer (not just the last 5)',
    page && inboxRows > 0 && customerRows > 5, JSON.stringify({ page, inboxRows, customerRows }));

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
