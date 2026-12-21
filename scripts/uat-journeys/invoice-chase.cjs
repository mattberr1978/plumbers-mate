// Chasing unpaid invoices: edit the reminder wording, switch on the automatic reminder, and no reminder button before the due date.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  await g.goto(`${BASE}/inbox/invoices/settings`);
  await g.getByLabel('Reminder text').fill('Hi, invoice {number} for {amount} is still open: {link}');
  await g.getByLabel(/Send one reminder by text/).check();
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });
  const kept = (await g.getByLabel('Reminder text').inputValue()).startsWith('Hi, invoice');
  const auto = await g.getByLabel(/Send one reminder by text/).isChecked();
  check('IC1', 'Chase: reminder wording and automatic reminder are saved', kept && auto);

  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Cleo');
  await g.getByLabel('Surname (optional)').fill('Chase');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900932');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).click();
  await g.getByTestId('invoice-lines').getByLabel('How many').nth(1).fill('1');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  await g.getByText('Sent by text ✓').waitFor({ timeout: 10000 });
  const none = (await g.getByRole('button', { name: 'Send a reminder' }).count()) === 0;
  check('IC2', 'Chase: no reminder button until the invoice is overdue', none);
};
