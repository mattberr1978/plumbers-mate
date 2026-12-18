// I4 prices that depend on travel: usual items have no fixed price; the box shows what was charged last time.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Trish');
  await g.getByLabel('Surname (optional)').fill('Travel');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900911');
  await g.getByRole('button', { name: 'Save customer' }).click();

  // Usual items without a price Gary set himself start empty (Boiler service was £75 before I4).
  await g.getByRole('link', { name: 'New invoice' }).first().click();
  let lines = g.getByTestId('invoice-lines');
  await lines.waitFor({ timeout: 10000 });
  const newInvoiceUrl = g.url();
  const names = (await lines.locator('b').allInnerTexts()).map((t) => t.trim());
  const last = Math.max(0, names.indexOf('Boiler service'));
  const item = names[last];
  const empty = (await lines.getByLabel('Price each (£)').nth(last).inputValue()) === '';
  await lines.getByLabel('How many').nth(last).fill('1');
  await lines.getByLabel('Price each (£)').nth(last).fill('137.50');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  check('TP1', 'Travel prices: a usual item starts with an empty price box', empty, item);

  // Next invoice for the same customer: still empty, with last time's price as a hint.
  await g.goto(newInvoiceUrl);
  lines = g.getByTestId('invoice-lines');
  await lines.waitFor({ timeout: 10000 });
  const stillEmpty = (await lines.getByLabel('Price each (£)').nth(last).inputValue()) === '';
  const hints = await lines.getByTestId('last-price').allInnerTexts();
  check('TP2', 'Travel prices: shows what this customer paid last time, as a hint only', stillEmpty && hints.includes('Last time for Trish: £137.50'), hints.join(' | '));
};
