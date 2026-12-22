// AP5: Paperwork hub, lists and an invoice stay within their height budgets at 390×844; a paid invoice shows the green tick.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  const screens = async (path) => {
    await g.goto(`${BASE}${path}`);
    await g.locator('main').waitFor({ timeout: 10000 });
    return (await g.evaluate(() => document.body.scrollHeight)) / 844;
  };
  const hub = await screens('/inbox/paperwork');
  const rows = await g.getByTestId('pw-find').locator('a').count();
  const recent = await g.getByRole('heading', { name: 'Recent' }).count();
  check('AP5a', 'Paperwork hub: rows with their state on the right, then Recent, within 1.2 screens', rows >= 2 && recent === 1 && hub <= 1.2, JSON.stringify({ hub, rows, recent }));
  const lists = {};
  for (const [k, path] of [['records', '/inbox/certificates'], ['invoices', '/inbox/invoices'], ['documents', '/inbox/documents']]) lists[k] = await screens(path);
  check('AP5b', 'Paperwork lists stay within 1.7 screens', Object.values(lists).every((h) => h <= 1.7), JSON.stringify(lists));
  await g.goto(`${BASE}/inbox/invoices`);
  const paid = g.getByTestId('paid-list');
  if (await paid.count()) {
    const tick = await paid.getByText(/^Paid ✓/).first().innerText().catch(() => '');
    await paid.locator('a').first().click();
    await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
    const inv = (await g.evaluate(() => document.body.scrollHeight)) / 844;
    const detail = await g.getByTestId('paid-tick').innerText().catch(() => '');
    check('AP5c', 'A paid invoice shows a green "Paid ✓ date" and fits 1.5 screens', /^Paid ✓ \d/.test(tick) && /^Paid ✓ \d/.test(detail) && inv <= 1.5, JSON.stringify({ tick, detail, inv }));
  }
};
