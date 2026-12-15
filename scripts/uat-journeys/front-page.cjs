// The front page sells Plumbers Mate: the headline, the demo button (demo copy), and the early access form,
// which saves the lead in Matt's list (no referrer).
module.exports = async ({ BASE, b, check }) => {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(`${BASE}/`);
  const h1 = await p.getByRole('heading', { level: 1 }).innerText();
  const demo = await p.getByRole('link', { name: 'Have a look round the demo' }).count();
  check('FP1', 'Front page: the headline and the "look round the demo" button show', /Never lose a big job to a missed call/.test(h1) && demo === 1, h1);
  await p.getByTestId('try-form').locator('input[name=name]').fill('Lena Landing');
  await p.getByTestId('try-form').locator('input[name=phone]').fill('07700 900979');
  await p.getByRole('button', { name: 'Try Plumbers Mate' }).click();
  const thanks = await p.getByRole('status').waitFor({ timeout: 15000 }).then(() => true, () => false);
  const admin = await (await b.newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/referrals`);
  const row = await admin.getByTestId('lead-row').filter({ hasText: 'Lena Landing' }).innerText().catch(() => '');
  check('FP2', 'Front page: early access with no job link saves the lead in Matt\'s list (no referrer)', thanks && /No referrer/.test(row), row);
};
