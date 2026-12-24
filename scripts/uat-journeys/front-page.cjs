// The front page sells Plumbers Mate: the headline, the demo button (demo copy), and the early access form,
// which saves the lead in Matt's list (no referrer).
module.exports = async ({ BASE, b, check }) => {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(`${BASE}/`);
  const h1 = await p.getByRole('heading', { level: 1 }).innerText();
  const demo = await p.getByRole('link', { name: 'Have a look round the demo' }).count();
  check('FP1', 'Front page: the headline and the "look round the demo" button show', /Get through your contract list without losing your own customers/.test(h1) && demo === 1, h1);

  // The story follows his day, in order, and what must stay honest: ask the contractor, still use their portal, no price.
  const heads = (await p.locator('main h2').allInnerTexts()).join(' | ');
  const body = await p.locator('main').textContent();
  const order = ['Paste your list', 'Your own customers', 'Copy your tally'].map((t) => heads.indexOf(t));
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const screens = await p.evaluate(() => document.body.scrollHeight / 844);
  check('FP3', 'Front page: list, own callers, tally – in that order, no sideways scroll, about 7 phone screens at most', order.every((x, i) => x >= 0 && (!i || x > order[i - 1])) && !wide && screens <= 7.2, `${heads} · ${screens.toFixed(1)} screens`);
  await p.getByText('Will my contractor mind?').click();
  const asked = await p.getByText('Ask them', { exact: false }).isVisible();
  check('FP4', 'Front page: honest about the contractor (ask them, their portal still used, text back not live yet) and shows no price', asked && /Do I still use the contractor’s app and portal\?Yes\.|contractor’s app and portal\?\+Yes\./.test(body) && /isn’t switched on for real phones yet/.test(body) && !/£\s?\d/.test(body));
  await p.locator('#try').scrollIntoViewIfNeeded();
  const barGone = await p.getByTestId('action-bar').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false);
  check('FP5', 'Front page: the bottom button steps aside once the form is on screen', barGone);
  await p.getByTestId('try-form').locator('input[name=name]').fill('Lena Landing');
  await p.getByTestId('try-form').locator('input[name=phone]').fill('07700 900979');
  await p.getByRole('button', { name: 'Try Plumbers Mate' }).click();
  const thanks = await p.getByRole('status').waitFor({ timeout: 15000 }).then(() => true, () => false);
  const admin = await (await b.newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/referrals`);
  const row = await admin.getByTestId('lead-row').filter({ hasText: 'Lena Landing' }).innerText().catch(() => '');
  check('FP2', 'Front page: early access with no job link saves the lead in Matt\'s list (no referrer)', thanks && /No referrer/.test(row), row);
};
