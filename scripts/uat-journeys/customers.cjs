// Customers and properties: add a landlord with two properties, find them by postcode, save one from an enquiry.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/customers/new`);
  await g.getByRole('link', { name: /^Landlord/ }).click();
  await g.getByLabel('First name').fill('Lena');
  await g.getByLabel('Surname (optional)').fill('Landlord');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900321');
  await g.locator('[name=bill_postcode]').fill('se12 8aa');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('link', { name: 'Add their first property' }).click();
  for (const [i, flat] of ['A', 'B'].entries()) {
    if (i) await g.getByRole('link', { name: '+ Add property' }).click();
    await g.locator('[name=prop_line1]').fill('4 Elm Rd');
    await g.locator('[name=prop_line2]').fill(`Flat ${flat}`);
    await g.locator('[name=prop_postcode]').fill('SE12 9XX');
    await g.getByRole('button', { name: 'Save property' }).click();
    await openFold('fold-properties');
    await wait(g.getByText(`4 Elm Rd, Flat ${flat}, SE12 9XX`));
  }
  const n = await g.getByTestId('properties-list').locator('li').count();
  check('CU1', 'Customers: a landlord with two properties', n === 2, String(n));

  await g.goto(`${BASE}/inbox/customers?q=se129xx`);
  const found = await wait(g.getByTestId('customers-list').getByText('Lena Landlord'));
  check('CU2', 'Customers: search by postcode finds them', found);

  // Save as customer opens the Add customer form, filled in from the enquiry – nothing is saved until Save.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasNotText: 'Gas smell' }).first().locator('a[href^="/inbox/"]').click().catch(() => {}); // N2: a gas smell hides Save as customer until made safe
  await g.getByTestId('action-dock').waitFor({ timeout: 10000 }).catch(() => {});
  if (await g.getByTestId('more-options').count()) await g.getByTestId('more-options').locator('summary').click(); // N2: in More options
  const btn = g.getByRole('link', { name: 'Save as customer' });
  const there = await wait(btn);
  if (there) await btn.click();
  const chooser = there && await wait(g.getByTestId('who-are-they'));
  if (chooser) await g.getByRole('link', { name: /^Homeowner/ }).click();
  const first = chooser && await wait(g.getByLabel('First name')) ? await g.getByLabel('First name').inputValue() : '';
  const mobile = chooser ? await g.getByLabel('Mobile', { exact: true }).inputValue().catch(() => '') : '';
  const filled = chooser && (first !== '' || mobile !== '');
  if (filled && !first) await g.getByLabel('First name').fill('Demo'); // a caller who didn't give a name
  if (filled) await g.getByRole('button', { name: 'Save customer' }).click();
  const saved = filled && await wait(g.getByRole('link', { name: 'Edit details' }).first());
  check('CU3', 'Customers: Save as customer opens a filled-in form, then saves', saved);
};
