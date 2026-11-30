// The Copy to GasApp button on an enquiry shows "Copied – paste into GasApp" (Dave Hart, 07700 900813).
module.exports = async ({ BASE, g, check }) => {
  await g.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hart' }).first().locator('a').first().click();
  await g.getByRole('button', { name: 'Copy to GasApp' }).waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Copy to GasApp' }).click();
  const ok = await g.getByRole('button', { name: /Copied – paste into GasApp/ }).waitFor({ timeout: 5000 }).then(() => true, () => false);
  const manual = await g.getByText(/Press and hold the text below/).isVisible().catch(() => false);
  check('GA1', 'Copy to GasApp: tap shows "Copied – paste into GasApp" (or the long-press text box)', ok || manual);
};
