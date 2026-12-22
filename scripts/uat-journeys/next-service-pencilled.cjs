// B4 + N4: sending a boiler service or gas safety record pencils in next year's visit. It's listed under "Pencilled in"
// on the Diary; tapping it opens the visit page, where Gary can move or remove it, and start this year's record.
// (File name sorts after gas-safety-records-homeowner-service.cjs, which sends Sam Customer's service record at 9 Oak Road.)
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const row = () => g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).first();

  await g.goto(`${BASE}/inbox/jobs`);
  await (async () => { const s = g.getByTestId('to-sort'); if (await s.count() && (await s.getAttribute('open')) === null) await s.locator(':scope > summary').click(); })(); // AP2: folded under "Still to sort"
  await g.getByTestId('pencilled-list').locator(':scope > summary').click();
  const shown = await wait(row());
  const words = shown ? await row().innerText() : '';
  check('PN1', 'Next service: a sent service record is pencilled in on the Diary (with the address and when they confirm)',
    shown && words.includes('9 Oak Road') && /confirm by text in [A-Z][a-z]{2}/.test(words), words.replace(/\s+/g, ' ').slice(0, 160));

  // Tapping it opens the visit, with its state and last time's record.
  await row().getByRole('link').first().click();
  const state = await wait(g.getByTestId('visit-state'));
  const stateText = state ? await g.getByTestId('visit-state').innerText() : '';
  const last = await g.getByTestId('last-record').count();
  check('PN2', 'Next service: the visit page says it\'s pencilled in, links last time\'s record and offers to start this year\'s', /Pencilled in/.test(stateText) && last === 1 && (await g.getByTestId('start-record').count()) === 1, stateText);

  // Move it a day earlier, then remove it.
  const visitUrl = g.url();
  await g.getByTestId('visit-move').locator('summary').click();
  const input = g.getByTestId('visit-move').locator('input[type=date]');
  const was = await input.inputValue();
  const d = new Date(`${was}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  const to = d.toISOString().slice(0, 10);
  await input.fill(to);
  await g.getByTestId('visit-move').getByRole('button', { name: 'Move', exact: true }).click();
  const moved = await wait(g.getByText(/Moved ✓/));
  await g.getByTestId('visit-move').locator('summary').click();
  const now = await g.getByTestId('visit-move').locator('input[type=date]').inputValue().catch(() => '');
  check('PN3', 'Next service: Gary can move a pencilled-in visit to another day from the visit page', moved && now === to && g.url().startsWith(visitUrl.split('?')[0]), `${was} → ${now}`);

  await g.getByRole('button', { name: 'Remove from the diary' }).click();
  const back = await wait(g.getByText('Removed from the diary ✓'));
  await g.goto(`${BASE}/inbox/jobs`);
  const gone = (await g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).count()) === 0;
  check('PN4', 'Next service: removing a pencilled-in visit goes back to its day and takes it off the Diary', back && gone);
};
