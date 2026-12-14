// SR5: real roads on the round map. The demo has no road data (GEO isn't live), so it says its times are estimates
// and draws a dashed straight line, labelled. Runs after rounds-map.cjs (file-name order), so a round day has visits.
// Then Gary sets London traffic to Heavy on Service days. (Ids RR*, as SD* is taken by share-docs.cjs.)
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);

  // RR1: a round day with two or more stops on the map → "Times are estimates" and "Straight line – no road data".
  await g.goto(`${BASE}/inbox/jobs`);
  const rows = g.getByTestId('round-row');
  const hrefs = (await wait(rows.first())) ? (await rows.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).slice(0, 8) : [];
  let seen = null;
  for (const h of hrefs) {
    await g.goto(`${BASE}${h}`);
    if (!(await wait(g.getByTestId('round-stops'), 5000))) continue;
    if (!(await wait(g.getByTestId('straight-line'), 1000))) continue;
    seen = { href: h, label: await g.getByTestId('straight-line').innerText(), source: await g.getByTestId('times-source').innerText(), total: await g.getByTestId('round-total').innerText() };
    break;
  }
  check('RR1', 'Real roads: with no road data the day page says "Times are estimates" and labels the dashed "Straight line – no road data" (no "Demo driving times")',
    !!seen && /Straight line – no road data/.test(seen.label) && /Times are estimates/.test(seen.source) && !/Demo driving times/.test(seen.source) && /about \d+ min driving/.test(seen.total),
    JSON.stringify(seen ?? { hrefs }));

  // RR2: Service days → London traffic → Heavy, Save, reload → still Heavy. Then back to Normal.
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/inbox/settings/rounds`);
  const box = page.getByTestId('london-traffic');
  const shown = await wait(box);
  const pick = async (v) => box.locator('label', { has: page.locator(`input[type=radio][value="${v}"]`) }).click();
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
    return wait(page.getByRole('status').filter({ hasText: 'Saved' }));
  };
  const normalFirst = shown && (await box.locator('input[value="1.3"]').isChecked());
  if (shown) await pick('1.5');
  const saved = shown && (await save());
  await page.reload();
  await wait(box);
  const kept = shown && (await box.locator('input[value="1.5"]').isChecked().catch(() => false));
  check('RR2', 'Service days: London traffic is Normal (+30%) to start; pick Heavy, Save, reload → still Heavy',
    normalFirst && saved && kept, JSON.stringify({ shown, normalFirst, saved, kept }));
  if (kept) { await pick('1.3'); await save(); }
  await page.close();
};
