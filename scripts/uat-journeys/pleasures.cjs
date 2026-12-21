// Y1: Mark paid shows a win and an Undo bar; Undo puts the invoice back; empty lists offer one helpful action.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Ned');
  await g.getByLabel('Surname (optional)').fill('Pleasure');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900941');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).click();
  await g.getByTestId('invoice-lines').getByLabel('How many').nth(1).fill('1');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  await g.getByText('Sent by text ✓').waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Mark paid' }).click();
  const win = await g.getByTestId('paid-win').innerText({ timeout: 10000 }).catch(() => '');
  check('YP1', 'Pleasures: Mark paid shows a win with real numbers', /^Nice one – £\d[\d,]*\.\d\d in\. /.test(win), win);
  const undo = g.getByTestId('undo-bar').getByRole('button', { name: 'Undo' });
  check('YP2', 'Pleasures: Mark paid has an Undo bar', await undo.isVisible());
  await undo.click();
  const back = await g.getByRole('button', { name: 'Mark paid' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('YP3', 'Pleasures: Undo puts the invoice back to unpaid', back);
};
