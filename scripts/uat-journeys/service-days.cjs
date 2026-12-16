// Your days (was Service days): no areas to set any more – days build up on their own. Gary sets how many
// services fit in a day; it's kept.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/inbox/more`);
  await page.getByRole('link', { name: /Your days/ }).click().catch(() => {});
  const perDay = page.locator('input[name=perDay]');
  const opened = await perDay.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const noAreas = (await page.locator('[data-testid^=round-SE]').count()) === 0;
  if (opened) await perDay.fill('6');
  await page.getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
  const saved = await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  await page.reload();
  await perDay.waitFor({ timeout: 10000 }).catch(() => {});
  const kept = opened && (await perDay.inputValue().catch(() => '')) === '6';
  check('RD1', 'Your days: More → Your days has no areas to set; Services a day 6, Save, reload → still 6', opened && noAreas && saved && kept, JSON.stringify({ opened, noAreas, saved, kept }));

  // Put the demo back as it was (7 a day).
  if (kept) {
    await perDay.fill('7');
    await page.getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
    await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 10000 }).catch(() => {});
  }
  await page.close();
};
