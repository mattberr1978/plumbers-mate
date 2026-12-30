// Invoices: set the first number, make an invoice for a customer, send it, mark it paid, see it on Money.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  await g.goto(`${BASE}/inbox/settings/business/your-business`);
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });

  await g.goto(`${BASE}/inbox/invoices/settings`);
  await g.getByLabel('Next invoice number').fill('2500');
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });

  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Ivy');
  await g.getByLabel('Surname (optional)').fill('Invoice');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900931');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).click();
  const lines = g.getByTestId('invoice-lines');
  await lines.getByLabel('How many').nth(1).fill('1'); // Boiler service
  await lines.getByLabel('Price each (£)').nth(1).fill('75'); // no fixed prices when travelPrices (I4) is on
  await lines.getByLabel('How many').nth(4).fill('2'); // Parts
  await lines.getByLabel('Price each (£)').nth(4).fill('12.50');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  const summary = await g.getByTestId('invoice-summary').innerText();
  check('IV1', 'Invoices: made from a customer, total added up', /£100\.00/.test(summary), summary);
  const heading = await g.locator('h1').first().innerText();
  check('IV2', 'Invoices: numbering carries on from the number Gary chose', /INV-2500/.test(heading), heading);

  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  const sent = await g.getByText('Sent by text ✓').waitFor({ timeout: 10000 }).then(() => true, () => false);
  const noEdit = (await g.getByRole('link', { name: 'Change the lines' }).count()) === 0;
  check('IV3', 'Invoices: sent by text, and can no longer be changed', sent && noEdit);

  await g.goto(`${BASE}/inbox/invoices`);
  const unpaid = await g.getByTestId('unpaid-list').getByText('Ivy Invoice').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('IV4', 'Invoices: shows on Money as waiting to be paid', unpaid);

  await g.getByTestId('unpaid-list').getByText('Ivy Invoice').click();
  await g.getByRole('button', { name: 'Mark paid' }).click();
  const paid = await g.getByText('Marked as paid ✓').waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/invoices`);
  const inPaid = await g.getByTestId('paid-list').getByText('Ivy Invoice').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('IV5', 'Invoices: marked paid moves it to Paid', paid && inPaid);
};
