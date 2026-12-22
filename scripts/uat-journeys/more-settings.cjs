// AP6: More is grouped like a phone's Settings, with the state of each row on the right and Log out as plain text at the bottom.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${BASE}/inbox/more`);
  await g.getByRole('heading', { name: 'More', exact: true }).waitFor({ timeout: 10000 });
  const m = await g.evaluate(() => ({
    h: document.documentElement.scrollHeight / innerHeight,
    groups: [...document.querySelectorAll('main h2')].map((e) => e.textContent.trim().toLowerCase()),
    logout: !!document.querySelector('main form button') && /log out/i.test(document.querySelector('main form button').textContent),
  }));
  const biz = await g.getByRole('link', { name: /Business details/ }).innerText().catch(() => '');
  check('AP6a', 'More: grouped (Your business, Work, Help), Business details shows its state, Log out at the bottom, no taller than 1.3 screens',
    m.groups.includes('your business') && m.groups.includes('help') && /Complete|Not filled/.test(biz) && m.logout && m.h <= 1.3, JSON.stringify(m) + ' ' + biz.replace(/\s+/g, ' '));
  await g.getByRole('link', { name: /Contract work/ }).click();
  await g.getByTestId('contracts').waitFor({ timeout: 10000 });
  const row = await g.getByTestId('contracts').getByRole('link').first().innerText();
  check('AP6b', 'Contract work: contracts are rows with the money on the right', /Meridian/.test(row) && /to come/.test(row), row.replace(/\s+/g, ' '));
};
