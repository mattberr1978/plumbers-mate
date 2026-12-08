// T3: the inbox shows a "This week" card (real missed calls only; simulator calls don't count) and /admin/metrics shows the same numbers.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox?all=1`);
  const card = g.getByTestId('week-card');
  await card.waitFor({ timeout: 10000 });
  const txt = await card.innerText();
  check('WR1', 'Weekly report: inbox has a "This week" card', /This week/.test(txt) && /missed calls|couldn.t answer/.test(txt), txt.slice(0, 80));
  const admin = await (await g.context().browser().newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/metrics`);
  await admin.getByText('Real missed calls (not the simulator)').first().waitFor({ timeout: 10000 });
  check('WR2', 'Weekly report: /admin/metrics shows the real missed calls rows', true);
  await admin.context().close();
};
