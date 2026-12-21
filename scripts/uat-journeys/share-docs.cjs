// D2: Share button on an invoice. On the test browser files can't be shared, so it falls back to the email app:
// the PDF downloads, the document shows "Shared …" and moves to sent. We read the mailto link instead of opening it.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Shari');
  await g.getByLabel('Surname (optional)').fill('Shared');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900941');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).click();
  await g.getByTestId('invoice-lines').getByLabel('How many').nth(1).fill('1');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  const btn = g.getByTestId('share-button');
  await btn.waitFor({ timeout: 10000 });
  const sameSize = await g.evaluate(() => {
    const a = document.querySelector('[data-testid=share-button]').getBoundingClientRect();
    const b = [...document.querySelectorAll('button')].find((x) => /Text it to the customer/.test(x.textContent)).getBoundingClientRect();
    return Math.abs(a.height - b.height) < 1 && Math.abs(a.width - b.width) < 1;
  });
  check('SD1', 'Share: button is on the invoice, same size as Send by text', sameSize);

  const download = g.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await btn.click();
  const dl = await download;
  await g.getByTestId('shared-note').waitFor({ timeout: 10000 }).catch(() => {});
  const shared = await g.getByTestId('shared-note').count();
  check('SD2', 'Share: PDF downloads and the invoice shows "Shared"', !!dl && /^INV-\d+ .*\.pdf$/.test(dl.suggestedFilename()) && shared === 1, dl && dl.suggestedFilename());
  const sent = await g.getByRole('button', { name: 'Text it again' }).count();
  check('SD3', 'Share: the draft moved to sent', sent === 1);
};
