// Customers and properties: add a customer, add two properties, find them by postcode, save one from an enquiry.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox/customers/new`);
  await g.getByLabel('Name').fill('Lena Landlord');
  await g.getByLabel('Phone').fill('07700 900321');
  await g.getByLabel('Billing postcode').fill('se12 8aa');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('heading', { name: 'Add a property' }).waitFor({ timeout: 10000 });
  for (const flat of ['A', 'B']) {
    await g.getByLabel('Address').fill(`4 Elm Rd, Flat ${flat}`);
    await g.getByLabel('Postcode').fill('SE12 9XX');
    await g.getByLabel('It’s rented out').check();
    await g.getByRole('button', { name: 'Save property' }).click();
    await g.getByText(`4 Elm Rd, Flat ${flat}`).waitFor({ timeout: 10000 });
  }
  const n = await g.getByTestId('properties-list').locator('li').count();
  check('CU1', 'Customers: a landlord with two properties', n === 2, String(n));

  await g.goto(`${BASE}/inbox/customers?q=se129xx`);
  const found = await g.getByTestId('customers-list').getByText('Lena Landlord').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('CU2', 'Customers: search by postcode finds them', found);

  await g.goto(`${BASE}/inbox`);
  await g.locator('a[href^="/inbox/"]').filter({ hasNotText: /Jobs|Hours|Inbox/ }).first().click().catch(() => {});
  const btn = g.getByRole('button', { name: 'Save as customer' });
  const there = await btn.waitFor({ timeout: 10000 }).then(() => true, () => false);
  if (there) await btn.click();
  const saved = there && await g.getByRole('heading', { name: 'Add a property' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('CU3', 'Customers: save an enquiry as a customer', saved);
};
