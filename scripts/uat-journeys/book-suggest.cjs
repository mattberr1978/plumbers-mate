// BS: Book it shows the best few slots by driving (service day for the area first) and what else is on the picked day.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox?all=1`);
  // An SE13 caller (Sue Marsh, Lewisham).
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Sue Marsh' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  const has = await wait(g.getByTestId('suggestion').first());
  const first = has ? (await g.getByTestId('suggestion').first().innerText()).replace(/\s+/g, ' ') : '';
  check('BS1', 'Book it: "Best fits" suggests a day and time with where it slots in', has && /, \d{1,2}(:\d{2})?(am|pm)/.test(first) && /(Between|After|Before|Nothing else booked)/.test(first), first.slice(0, 120));
  if (!has) return;
  await g.getByTestId('suggestion').first().click();
  const panel = await wait(g.getByTestId('day-jobs'));
  const exact = await g.locator('input[name=slot][value=exact]').isChecked();
  const txt = panel ? await g.getByTestId('day-jobs').innerText() : '';
  check('BS2', 'Book it: tapping a suggestion picks that day and time, and shows what else is on that day', panel && exact && /(Already on|Nothing else on)/.test(txt), txt.slice(0, 120));
};
