// Find a customer fast: type in the box (no Search button), phone in any format, no-match message, same box on the pickers.
// Relies on Lena Landlord (SE12 9XX, 07700 900321) saved by customers.cjs, which runs first.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/customers`);
  const box = g.getByLabel('Search customers');
  const noButton = (await g.getByRole('button', { name: 'Search' }).count()) === 0;
  await box.fill('lena');
  const marked = await wait(g.locator('[data-testid=customers-list] mark').first());
  const typed = marked && (await g.getByTestId('customers-list').innerText()).includes('Lena');
  check('FC1', 'Find a customer: typing filters the list, matching text is highlighted, no Search button', noButton && typed && marked);

  await box.fill('+44 7700 900321');
  await g.waitForURL(/q=/, { timeout: 10000 }).catch(() => {});
  const byPhone = await wait(g.getByTestId('customers-list').getByText('900321').first());
  check('FC2', 'Find a customer: found by phone number in another format', byPhone);

  await box.fill('xyzzy');
  const none = await wait(g.getByRole('link', { name: 'Add them as a new customer' }));
  if (none) await g.getByRole('link', { name: 'Add them as a new customer' }).click();
  await g.getByRole('link', { name: /^Homeowner/ }).click().catch(() => {});
  const prefilled = none && await wait(g.getByLabel('First name')) && (await g.getByLabel('First name').inputValue()).toLowerCase() === 'xyzzy';
  check('FC3', 'Find a customer: no match offers a new customer with the name filled in', prefilled);

  await g.goto(`${BASE}/inbox/invoices/new`);
  await g.getByLabel('Search customers').fill('se129xx');
  const onPicker = await wait(g.getByTestId('pick-customer').getByText('Lena').first());
  check('FC4', 'Find a customer: the same search is on the new invoice page', onPicker);
};
