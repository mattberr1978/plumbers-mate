// C6: with two jobs booked today the Jobs tab suggests a best order with the driving total.
// Books Dave Hart (07700 900813) and the first other enquiry in the inbox for this evening, then cancels both.
// On a round day the demo's own visits (seed-rounds.ts) are on today's list too, so there can be more than two.
module.exports = async ({ BASE, g, check }) => {
  const bookToday = async (link) => {
    await link.click();
    await g.getByRole('link', { name: 'Book it' }).click();
    await g.getByText('Which day?').waitFor({ timeout: 10000 });
    await g.locator('input[name=date]').nth(0).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await g.getByText('Evening 5–8').click();
    await g.getByRole('button', { name: /Confirm booking/ }).click();
    await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
    return g.url();
  };
  await g.goto(`${BASE}/inbox?all=1`);
  const rows = g.getByTestId('inbox-list').locator('li');
  const urls = [];
  try {
    urls.push(await bookToday(rows.filter({ hasText: 'Hart' }).first().locator('a').first()));
    await g.goto(`${BASE}/inbox?all=1`);
    urls.push(await bookToday(rows.filter({ hasNotText: 'Hart' }).filter({ hasNotText: 'Gas smell' }).first().locator('a').first()));
  } catch (e) {
    // After 8pm today's evening slot has gone; nothing to plan.
    check('DP0', 'Day plan: today\'s evening slot has gone, so the journey is skipped', new Date().getHours() >= 20, String(e).slice(0, 80));
    return;
  }
  await g.goto(`${BASE}/inbox/jobs`);
  const plan = g.getByTestId('day-plan');
  await plan.waitFor({ timeout: 10000 });
  const txt = await plan.innerText();
  check('DP1', 'Day plan: Jobs tab shows "Today\'s best order" with the driving minutes and both jobs', /best order/i.test(txt) && /About \d+ min driving/.test(txt) && (await plan.locator('li').count()) >= 2 && /Hart/.test(txt), txt.slice(0, 80));
  for (const u of urls) {
    await g.goto(u);
    await g.getByRole('button', { name: 'Cancel', exact: true }).click();
    await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
  }
};
