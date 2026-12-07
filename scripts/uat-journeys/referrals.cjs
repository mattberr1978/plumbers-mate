// L2: a trade opens the footer link on a job page, asks to try Plumbers Mate; Matt sees who introduced them;
// Gary sees the first name only; Matt marks Joined then Reward given.
module.exports = async ({ BASE, b, g, check, textsTo }) => {
  // RF1: the form from the Gary Gas link, the lead shows in Matt's list tagged to Gary.
  const guest = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(`${BASE}/?ref=gary-gas&src=job_link`);
  await guest.getByTestId('try-form').waitFor({ timeout: 10000 });
  await guest.locator('input[name=name]').fill('Rita Referred');
  await guest.locator('input[name=phone]').fill('07700 900971');
  await guest.locator('select[name=trade]').selectOption('Electrician');
  await guest.getByRole('button', { name: 'Try Plumbers Mate' }).click();
  await guest.getByRole('status').waitFor({ timeout: 15000 });
  const admin = await (await b.newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' } })).newPage();
  await admin.goto(`${BASE}/admin/referrals`);
  const row = admin.getByTestId('lead-row').filter({ hasText: 'Rita Referred' });
  const rowText = await row.innerText();
  const thanks = (await textsTo('+447700900971')).some((x) => x.includes('Matt from Plumbers Mate will be in touch'));
  check('RL1', 'Referrals: the Try form from a job link saves the lead, tagged "Gary Gas · job link", and texts a thank-you', /Gary Gas · job link/.test(rowText) && thanks, rowText);

  // RF2: Gary sees the first name and trade, no phone.
  await g.goto(`${BASE}/inbox/referrals`);
  const mine = await g.getByTestId('my-referrals').innerText();
  check('RL2', 'Referrals: Gary sees "Rita · Electrician" with no phone number', mine.includes('Rita · Electrician') && !mine.includes('900971') && !mine.includes('Referred'), mine);

  // RF3: Matt marks Joined then Reward given.
  await row.getByRole('button', { name: 'Joined' }).click();
  await admin.getByTestId('lead-row').filter({ hasText: 'Rita Referred' }).getByRole('button', { name: 'Reward given' }).click();
  await g.reload();
  const after = await g.getByTestId('my-referrals').innerText();
  check('RL3', 'Referrals: Joined then Reward given shows "Joined – reward given ✓" for Gary', after.includes('Joined – reward given ✓'), after);
};
