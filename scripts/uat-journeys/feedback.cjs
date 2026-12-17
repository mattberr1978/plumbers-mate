// Gary answers a question and sends an idea on "Ideas and questions"; Matt sees both in /admin/feedback.
module.exports = async ({ BASE, b, check }) => {
  const g = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await g.goto(`${BASE}/login`);
  await g.getByRole('button', { name: 'Open Gary Gas’s inbox' }).click();
  await g.getByTestId('inbox-list').waitFor({ timeout: 10000 }).catch(() => {});
  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'More' }).click();
  await g.getByRole('link', { name: /Ideas and questions/ }).click();
  await g.getByRole('heading', { name: 'Ideas and questions' }).waitFor({ timeout: 10000 });
  if (!(await g.locator('#q-payment').isVisible())) await g.getByText(/more questions/).click(); // only 3 open questions show at first
  await g.locator('#q-payment').getByRole('button', { name: 'A mix' }).click();
  await g.getByText('Thanks – saved.').waitFor({ timeout: 10000 });
  const answered = await g.getByTestId('answered-questions').innerText();
  await g.getByLabel('Your idea').fill('UAT idea: remind me when filters run low');
  await g.getByRole('button', { name: 'Send to Matt' }).click();
  await g.getByText('Thanks – Matt will see it.').waitFor({ timeout: 10000 });
  check('FB1', 'Gary answers a question and sends an idea on Ideas and questions', /How do customers pay you now/.test(answered));

  const admin = await (await b.newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/feedback`);
  const list = await admin.getByTestId('feedback-list').innerText();
  check('FB2', 'Matt sees Gary\'s answers and ideas at /admin/feedback', list.includes('UAT idea: remind me when filters run low') && list.includes('A mix'));
};
