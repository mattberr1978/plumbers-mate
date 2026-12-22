// UX3: Business details as a short checklist – four rows with ticks, each opening its own short page that saves only its own boxes.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const screens = () => g.evaluate(() => document.body.scrollHeight / 844);
  const before = g.viewportSize();
  await g.setViewportSize({ width: 390, height: 844 });

  // The hub: four rows, fits one screen.
  await g.goto(`${BASE}/inbox/settings/business`);
  const list = await wait(g.getByTestId('business-checklist'));
  const titles = list ? (await g.getByTestId('business-checklist').getByTestId('business-row-title').allInnerTexts()).map((t) => t.replace(/\s*– (done|to do)$/, '')) : [];
  const hub = await screens();
  check('BC1', 'Business details: a checklist of Your business, Gas Safe, Getting paid, Logo – fits one screen', JSON.stringify(titles) === JSON.stringify(['Your business', 'Gas Safe', 'Getting paid', 'Logo']) && hub <= 1, JSON.stringify({ titles, hub }));

  // "Fill in your business details" lands on the first section without a tick.
  await g.goto(`${BASE}/inbox/settings/business/start`);
  const firstTodo = /\/inbox\/settings\/business\/(your-business|gas-safe|getting-paid|logo)$/.test(g.url());
  check('BC2', '"Fill in your business details" goes straight to the first section that isn’t done', firstTodo, g.url());

  // Each section is short: at most 1.5 screens.
  const heights = {};
  for (const s of ['your-business', 'gas-safe', 'getting-paid', 'logo']) {
    await g.goto(`${BASE}/inbox/settings/business/${s}`);
    await wait(g.getByRole('button', { name: 'Save', exact: true }));
    heights[s] = Math.round((await screens()) * 100) / 100;
  }
  check('BC3', 'Each section fits in one and a half screens', Object.values(heights).every((h) => h <= 1.5), JSON.stringify(heights));

  // Same rules as before: a bad Gas Safe number is caught on its own page; a good one saves and goes back to the hub ticked.
  await g.goto(`${BASE}/inbox/settings/business/gas-safe`);
  await g.getByLabel('Gas Safe registration number').fill('abc');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const caught = await wait(g.getByText('Gas Safe registration number is 5 to 8 digits'));
  await g.getByLabel('Gas Safe registration number').fill('000000');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await wait(g.getByRole('status').getByText('Saved ✓'));
  const ticked = saved && (await g.getByRole('link', { name: /^Gas Safe/ }).getAttribute('data-done')) === 'yes';
  const back = /\/inbox\/settings\/business\?saved=gas-safe$/.test(g.url());
  check('BC4', 'Gas Safe saves on its own (bad number caught), back to the checklist with “Saved ✓” and a tick', caught && saved && ticked && back, JSON.stringify({ caught, saved, ticked, url: g.url() }));

  if (before) await g.setViewportSize(before);
};
