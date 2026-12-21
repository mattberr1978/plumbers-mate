// UX2 New job: short screens. A regular customer fits in 1.3 screens, a new customer in 2 (390×844).
// Relies on Nora Newman (one property) saved by new-job.cjs, which runs first.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, timeout = 10000) => loc.waitFor({ timeout }).then(() => true, () => false);
  const screens = () => g.evaluate(() => document.body.scrollHeight / 844);
  await g.setViewportSize({ width: 390, height: 844 });

  // New customer: postcode finder only until "Enter it myself"; the times wait for a day.
  await g.goto(`${BASE}/inbox/jobs/new`);
  await g.getByRole('heading', { name: 'New job' }).waitFor({ timeout: 10000 });
  const boxesHidden = !(await g.locator('[name=bill_line1]').isVisible());
  const timesHidden = !(await g.getByText('Morning', { exact: false }).first().isVisible().catch(() => false));
  const newScreens = await screens();
  check('NS1', 'New job: a new customer starts with the postcode finder only, no times until a day is picked, and fits in 2 screens',
    boxesHidden && timesHidden && newScreens <= 2, `${newScreens.toFixed(2)} screens`);
  await g.getByTestId('address-finder').first().getByRole('button', { name: 'Enter it myself' }).click();
  check('NS2', 'New job: "Enter it myself" opens the address boxes', await g.locator('[name=bill_line1]').isVisible());

  // Regular customer with one property: one line with Change.
  await g.goto(`${BASE}/inbox/jobs/new`);
  await g.getByLabel('Search customers').fill('nora');
  await g.getByTestId('pick-customer').getByText('Nora Newman').first().click();
  await wait(g.getByTestId('picked-customer'));
  const props = await g.locator('input[name=where]').count();
  const oneLine = props !== 2 ? false : await wait(g.getByTestId('where-one'), 3000);
  const regScreens = await screens();
  check('NS3', 'New job: a saved customer\'s property is one line with Change, and the page (before a day is picked) is at most 1.3 screens',
    oneLine && regScreens <= 1.3, `${props} radios, ${regScreens.toFixed(2)} screens`);
};
