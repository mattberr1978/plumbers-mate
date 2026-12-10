// J1: date chips, search and "Clear" on Jobs, Everything you've sent, Gas safety records and Invoices.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox/jobs`);
  // N3: with the new layout Jobs opens on Today and the date chips are behind Find a date.
  const findADate = (await g.getByTestId('find-a-date').count()) > 0;
  if (findADate) await g.getByTestId('find-a-date').locator(':scope > summary').click();
  await g.getByRole('link', { name: 'Next week', exact: true }).click();
  await g.waitForURL(/range=nextweek/, { timeout: 10000 });
  check('JD1', 'Jobs: the Next week chip is pressed and the page says which jobs it shows', (await g.getByRole('link', { name: 'Next week', exact: true }).getAttribute('aria-pressed')) === 'true' && (await g.getByText('Jobs on the days you picked').count()) === 1);

  await g.goto(`${BASE}/inbox/more`);
  await g.goto(`${BASE}/inbox/jobs`);
  if (findADate) {
    // N3: coming back opens on Today, not the last dates picked.
    const onToday = await g.getByTestId('jobs-today').waitFor({ timeout: 10000 }).then(() => true, () => false);
    check('JD2', 'Jobs: coming back later opens on Today (new layout)', onToday && !/range=/.test(g.url()), g.url());
    await g.goto(`${BASE}/inbox/jobs?range=nextweek`);
  } else {
    await g.waitForURL(/range=nextweek/, { timeout: 10000 });
    check('JD2', 'Jobs: coming back later remembers the last chip', true, g.url());
  }

  await g.getByRole('link', { name: 'Clear' }).first().click();
  await g.waitForURL(/all=1/, { timeout: 10000 });
  const cleared = findADate ? (await g.getByTestId('jobs-today').count()) === 1 : (await g.getByText('Everything booked, soonest first').count()) === 1;
  check('JD3', 'Jobs: Clear goes back to everything booked', cleared);

  await g.goto(`${BASE}/inbox/documents?q=zzzznotacustomer`);
  await g.getByTestId('filter-empty').waitFor({ timeout: 10000 });
  const t = await g.getByTestId('filter-empty').innerText();
  check('JD4', 'Everything you’ve sent: an empty search says what was searched and offers Clear', /zzzznotacustomer/.test(t) && /Clear/.test(t), t);

  await g.goto(`${BASE}/inbox/certificates?range=today`);
  check('JD5', 'Gas safety records: date chips are there', (await g.getByRole('link', { name: 'This month', exact: true }).count()) === 1);

  await g.goto(`${BASE}/inbox/invoices?status=overdue`);
  check('JD6', 'Invoices: filters by status', (await g.getByRole('link', { name: 'Overdue', exact: true }).getAttribute('aria-pressed')) === 'true' && (await g.getByTestId('paid-list').count()) === 0);
  // Leave the browser as we found it: later journeys expect unfiltered lists.
  await g.evaluate(() => sessionStorage.clear());
};
