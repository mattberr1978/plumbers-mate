// SR1: Gary picks which day he's usually in each area (More → Service days).
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/inbox/more`);
  await page.getByRole('link', { name: /Service days/ }).click().catch(() => {});
  const row = page.getByTestId('round-SE12');
  const opened = await row.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const box = (day) => row.locator(`input[type=checkbox][value="${day}"]`);
  const tue = box(2);
  const fri = box(5);
  // Tap the chip (the label round the hidden tick box).
  const tap = (day) => row.locator('label', { has: page.locator(`input[type=checkbox][value="${day}"]`) }).click();
  if (opened && !(await tue.isChecked())) await tap(2);
  if (opened && !(await fri.isChecked())) await tap(5);
  await page.getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
  const saved = await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  await page.reload();
  await row.waitFor({ timeout: 10000 }).catch(() => {});
  const kept = opened && (await tue.isChecked().catch(() => false)) && (await fri.isChecked().catch(() => false));
  check('RD1', 'Service days: More → Service days, tick Tue and Fri for SE12, Save, reload → still ticked', opened && saved && kept, JSON.stringify({ opened, saved, kept }));

  // Put the demo back as it was (SE12 on Tuesdays only).
  if (kept) {
    await tap(5);
    await page.getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
    await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 10000 }).catch(() => {});
  }
  await page.close();
};
