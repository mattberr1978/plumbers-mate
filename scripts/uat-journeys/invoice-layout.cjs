// I3: invoice that looks like a proper invoice – own number prefix, account name, a job address that differs from who pays.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  await g.goto(`${BASE}/inbox/settings/business/getting-paid`);
  await g.getByLabel('Account name').fill('Gary Gas Heating Ltd');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await g.getByText('Saved ✓').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('IL1', 'Invoice layout: account name saves in Business details', saved);

  await g.goto(`${BASE}/inbox/invoices/settings`);
  await g.getByLabel('Invoice number prefix').fill('gg');
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });
  const next = await g.getByTestId('next-invoice-number').innerText();
  check('IL2', 'Invoice layout: Gary sets his own number prefix', /^GG-\d{4}$/.test(next), next);

  await g.goto(`${BASE}/inbox/customers/new`);
  await g.getByRole('link', { name: /^Landlord/ }).click();
  await g.getByLabel('First name').fill('Acme Lettings (demo)');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900941');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).first().click();
  const box = g.getByTestId('job-address');
  const ticked = await box.getByLabel('Job address is the same as the customer’s address').isChecked();
  const hiddenWhenSame = !(await box.getByLabel('Job address', { exact: true }).isVisible());
  await box.getByLabel('Job address is the same as the customer’s address').uncheck();
  await box.getByLabel('Job address', { exact: true }).fill('Flat 2, 9 Elm Road, Lee SE12 9XX');
  check('IL3', 'Invoice layout: “same address” is on by default, job address appears when it’s off', ticked && hiddenWhenSame);

  const lines = g.getByTestId('invoice-lines');
  await lines.getByLabel('How many').nth(1).fill('1'); // Boiler service
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  const heading = await g.locator('h1').first().innerText();
  const summary = await g.getByTestId('invoice-summary').innerText();
  check('IL4', 'Invoice layout: invoice uses the prefix and keeps the job address', /GG-\d{4}/.test(heading) && /Flat 2, 9 Elm Road/.test(summary), `${heading} | ${summary}`);

  const href = await g.getByRole('link', { name: 'Open the PDF' }).getAttribute('href');
  const res = await g.request.get(`${BASE}${href}`);
  const body = await res.body();
  check('IL5', 'Invoice layout: the PDF opens', res.ok() && body.subarray(0, 5).toString() === '%PDF-', `${res.status()}`);

  // Put the prefix back so later journeys see INV numbers.
  await g.goto(`${BASE}/inbox/invoices/settings`);
  await g.getByLabel('Invoice number prefix').fill('INV');
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });
};
