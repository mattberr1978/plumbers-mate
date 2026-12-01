// This week's jobs: the Jobs tab lists booked jobs by day, cancelled jobs vanish, empty state is friendly.
// Uses Dave Hart (07700 900813), the big-job enquiry from the reader journey; book-it.cjs leaves him unbooked.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox`);
  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Jobs', exact: true }).click();
  await g.getByText('Jobs this week').waitFor({ timeout: 10000 });
  const empty = await g.getByText('Nothing booked yet').count();
  check('JB1', 'Jobs tab: nothing booked yet shows the friendly empty message', empty === 1);

  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hart' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  // Tomorrow, so the test doesn't fail after 8pm when today's evening slot has gone.
  await g.locator('input[name=date]').nth(1).check({ force: true });
  await g.getByText('Evening 5–8').click();
  await g.getByRole('button', { name: 'Book it' }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  const enquiryUrl = g.url();

  await g.goto(`${BASE}/inbox/jobs`);
  const list = g.getByTestId('jobs-list');
  await list.waitFor({ timeout: 10000 });
  const txt = await list.innerText();
  check('JB2', 'Jobs tab: a job booked for tomorrow shows under Tomorrow with its slot and name', /tomorrow/i.test(txt) && /Evening/.test(txt) && /Hart/.test(txt), txt.slice(0, 80));

  await list.getByRole('link', { name: /Hart/ }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  check('JB3', 'Jobs tab: tapping a job opens the enquiry', g.url() === enquiryUrl, g.url());

  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
  await g.goto(`${BASE}/inbox/jobs`);
  check('JB4', 'Jobs tab: a cancelled job disappears', (await g.getByText('Nothing booked yet').count()) === 1);
};
