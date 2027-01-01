// C7 Several properties, one visit: Gary adds a landlord gas check for Dele Okafor (demo landlord, three houses in Lee),
// then on Book it ticks his other two houses. One visit, one text to the landlord listing all three, "3 properties" in the diary,
// and Book it (to change it) says how long the whole visit takes.
module.exports = async ({ BASE, g, check, textsTo }) => {
  const wait = (loc, timeout = 10000) => loc.waitFor({ timeout }).then(() => true, () => false);
  const chip = (name) => g.locator('label').filter({ hasText: new RegExp(`^${name}`) }).first().click();

  await g.goto(`${BASE}/inbox/jobs/new`);
  await g.getByRole('heading', { name: 'New job' }).waitFor({ timeout: 10000 });
  await g.getByLabel('Search customers').fill('okafor');
  await g.getByTestId('pick-customer').getByText('Dele Okafor').first().click();
  await wait(g.getByTestId('picked-customer'));
  await chip('Landlord gas check');
  await chip('Not booked yet');
  await g.getByRole('button', { name: /^Save – to sort later/ }).click();
  await wait(g.getByRole('heading', { name: 'Dele Okafor' }));

  await g.getByRole('link', { name: 'Book it' }).first().click();
  await g.getByRole('heading', { name: /Book it/ }).waitFor({ timeout: 10000 });
  const fold = g.getByTestId('visit-add');
  const offered = await wait(fold, 5000);
  if (offered) await fold.locator('summary').click();
  const boxes = g.getByTestId('visit-property').locator('input[type=checkbox]');
  const count = offered ? await boxes.count() : 0;
  check('SP1', 'Several properties: Book it for a landlord offers "Add another property" with his other houses', count === 2, `${count} offered`);
  for (let i = 0; i < count; i++) await boxes.nth(i).check();

  await g.locator('input[name=date]').nth(1).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByText('Morning 8–12').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  const booked = await wait(g.getByTestId('booking-box'));
  const t = (await textsTo('+447700900451')).filter((x) => /you're booked for/.test(x));
  const last = t[t.length - 1] ?? '';
  check('SP2', 'Several properties: one confirmation text to the landlord lists all three addresses',
    booked && t.length === 1 && /3 properties: /.test(last) && ['Taunton Road', 'Effingham Road', 'Leyland Road'].every((s) => last.includes(s)),
    last.slice(-140));

  // Opening Book it again (to change it) says how long the whole visit takes: 3 × 45 min.
  const jobId = (new URL(g.url()).pathname.match(/^\/inbox\/([^/]+)/) ?? [])[1];
  await g.goto(`${BASE}/inbox/${jobId}/book`);
  const what = g.getByTestId('book-what');
  const len = (await wait(what)) ? ((await what.textContent()) ?? '') : '';
  check('SP4', 'Several properties: changing the booking shows the whole visit\'s length', /about 2¼ hours – 3 properties/.test(len), len);

  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  await g.goto(`${BASE}/inbox/jobs/day/${tomorrow}`);
  const row = await wait(g.locator('main').getByText(/3 properties/).first());
  check('SP3', 'Several properties: the day\'s job list says "3 properties"', row);
};
