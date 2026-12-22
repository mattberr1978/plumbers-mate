// AP8: Route day and a stop – calm look. A stop page fits one screen; after Done the banner names the next stop.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${BASE}/inbox/route`);
  await g.getByTestId('route-days').getByRole('link').first().click();
  await g.getByTestId('next-stop').waitFor({ timeout: 10000 }).catch(() => {});
  const threeButtons = await g.getByTestId('next-stop').getByRole('link', { name: 'Directions' }).count();
  await g.getByTestId('next-stop').locator('a').first().click();
  await g.getByTestId('stop-address').waitFor({ timeout: 10000 }).catch(() => {});
  const h = await g.evaluate(() => document.body.scrollHeight / 844);
  const choices = await g.getByRole('button', { name: 'Done ✓' }).count() + await g.getByRole('link', { name: 'No access' }).count();
  check('AP8a', 'A stop: Done and No access are the two choices and the page is at most one screen', choices === 2 && h <= 1.05 && threeButtons === 1, `height ${h.toFixed(2)} screens`);
  await g.getByRole('button', { name: 'Done ✓' }).click();
  await g.getByRole('status').waitFor({ timeout: 10000 }).catch(() => {});
  const next = await g.getByTestId('next-up').innerText().catch(() => '');
  check('AP8b', 'After Done, the banner says which stop is next', /^Next: .+/.test(next) || (await g.getByTestId('route-finished').count()) > 0, next);
};
