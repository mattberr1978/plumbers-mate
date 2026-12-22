// AP4: Customers hub, a customer and a property as calm grouped screens, inside their height budgets (390×844 on the demo).
// Relies on the demo landlord Dele Okafor (three houses) and Lena Landlord (saved by customers.cjs: two properties).
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.setViewportSize({ width: 390, height: 844 });

  await g.goto(`${BASE}/inbox/customers`);
  await wait(g.getByTestId('customers-list'));
  const heads = (await g.locator('main section h2').allInnerTexts()).map((t) => t.toUpperCase());
  const order = ['RECENT', 'LANDLORDS AND AGENTS', 'EVERYONE'].map((t) => heads.findIndex((h) => h.startsWith(t)));
  const hubScreens = await g.evaluate(() => document.body.scrollHeight / 844);
  check('AP4a', 'Customers hub: search, then Recent, Landlords and agents, Everyone (letters) as groups, within 1.5 screens',
    await wait(g.getByLabel('Search customers')) && order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2] && hubScreens <= 1.5,
    JSON.stringify({ heads, hubScreens: Math.round(hubScreens * 100) / 100 }));

  const letter = g.getByTestId('letter-bar').locator('a').first();
  const letterText = (await letter.innerText()).trim();
  await letter.click();
  await g.waitForURL(/letter=/, { timeout: 10000 }).catch(() => {});
  const shown = await g.getByTestId('customers-everyone').locator('a[href^="/inbox/customers/"]').allInnerTexts();
  check('AP4b', 'Customers hub: Everyone opens one letter at a time', shown.length > 0 && shown.every((t) => t.trim().toUpperCase().startsWith(letterText)), JSON.stringify({ letterText, shown: shown.slice(0, 3) }));

  // Smart default: a landlord with one home opens on that home (Lena has two, so she opens on her page).
  await g.goto(`${BASE}/inbox/customers?q=Lena`);
  await g.getByTestId('customers-list').getByText('Lena Landlord').first().click();
  const lenaPage = await wait(g.getByTestId('customer-new-job'));
  const call = await wait(g.getByTestId('customer-actions'));
  const homes = await g.getByTestId('property-card').count();
  check('AP4c', 'Customer: header with Call, then Homes as rows (one per property)', lenaPage && call && homes === 2, `homes ${homes}`);

  // A property page: next check, appliances, certificates, the gas rate tool folded.
  await g.getByTestId('property-card').first().click();
  const there = await wait(g.getByTestId('start-gas-record'));
  const parts = (await g.locator('main section h2').allInnerTexts()).map((t) => t.toUpperCase());
  const rateFolded = await g.getByTestId('fold-gas-rate').evaluate((d) => !d.open).catch(() => false);
  const propScreens = await g.evaluate(() => document.body.scrollHeight / 844);
  check('AP4d', 'Property: next check and Start gas record on top, Appliances, Certificates, gas rate folded, within 1.5 screens',
    there && parts.includes('APPLIANCES') && parts.includes('CERTIFICATES') && rateFolded && propScreens <= 1.5, JSON.stringify({ parts, rateFolded, propScreens }));
  await g.getByRole('link', { name: 'Edit details' }).click();
  check('AP4e', 'Property: Edit details opens the form', await wait(g.getByRole('button', { name: 'Save property' })));
};
