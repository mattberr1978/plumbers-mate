// A2 – address finder: type a postcode, tap Find address, tap the house; the four boxes fill in and stay editable.
// "Enter it myself" when it isn't listed. Demo addresses are made up (e.g. "Radiator Row") – never real ones.
module.exports = async ({ BASE, g, check }) => {
  // UX5: on a customer's page, properties are a folded row; open it (if it isn't already) before reading it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const val = (name) => g.locator(`[name=${name}]`).inputValue();

  // A homeowner: their address is found from the postcode.
  await g.goto(`${BASE}/inbox/customers/new?kind=homeowner`);
  await g.getByLabel('First name').fill('Ada');
  await g.getByLabel('Surname (optional)').fill('Finder');
  await g.getByLabel('Find by postcode').fill('se12 8aa');
  await g.getByRole('button', { name: 'Find address' }).click();
  const list = g.getByRole('list', { name: 'Pick the address' });
  const listed = await wait(list.getByRole('button').first());
  const picked = listed ? (await list.getByRole('button').first().innerText()).trim() : '';
  if (listed) await list.getByRole('button').first().click();
  const filled = /^\d+ Radiator Row$/.test(await val('bill_line1')) && (await val('bill_town')) === 'London' && (await val('bill_postcode')) === 'SE12 8AA';
  await g.locator('[name=bill_line2]').fill('Side door');
  const editable = (await val('bill_line2')) === 'Side door';
  check('AF1', 'Address finder: postcode → Find address → tap the house fills the boxes, still editable', listed && filled && editable, picked);

  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-properties');
  const line1 = picked.split(',')[0];
  const saved = await wait(g.getByText(new RegExp(`${line1}, Side door, London, SE12 8AA`)).first());
  check('AF2', 'Address finder: the picked address is saved, and the home is the property (same address)', saved, line1);

  // Not listed: a message, then type it in.
  await g.goto(`${BASE}/inbox/customers/new?kind=landlord`);
  await g.getByLabel('Find by postcode').first().fill('SW1A 1AA');
  await g.getByRole('button', { name: 'Find address' }).first().click();
  const none = await wait(g.getByRole('status').getByText(/No addresses found for SW1A 1AA/));
  await g.getByRole('button', { name: 'Enter it myself' }).first().click();
  const focused = await g.locator('[name=bill_line1]').evaluate((el) => el === document.activeElement);
  check('AF3', 'Address finder: nothing found → “Enter it myself” goes to the boxes', none && focused);
};
