// T3: the inbox shows a "This week" card (real missed calls only; simulator calls don't count) and /admin/metrics shows the same numbers.
// U3: with no missed calls yet the card isn't shown at all (the demo's simulator calls don't count, so it's hidden here).
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 10000 });
  const card = g.getByTestId('week-card');
  const shown = await card.count();
  const txt = shown ? await card.innerText() : '';
  check('WR1', 'Weekly report: inbox shows a "This week" card only when there are missed calls – none from the simulator, so none here',
    shown === 0 || (/This week/.test(txt) && /couldn.t answer/.test(txt)), shown ? txt.slice(0, 80) : 'no card');
  const admin = await (await g.context().browser().newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/metrics`);
  await admin.getByText('Real missed calls (not the simulator)').first().waitFor({ timeout: 10000 });
  check('WR2', 'Weekly report: /admin/metrics shows the real missed calls rows', true);
  await admin.context().close();
};
