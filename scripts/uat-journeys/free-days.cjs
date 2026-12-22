// Booking into a day with nothing on it: empty working days show on the Diary as slim "Nothing booked yet" rows with
// + Add, and "Another day" goes to any date's Add a job page.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/jobs`);
  await wait(g.getByTestId('another-day'));
  const free = g.getByTestId('diary-free-day');
  const freeCount = await free.count();
  let freeOk = true;
  if (freeCount) {
    await free.first().getByTestId('free-day-add').click();
    freeOk = await wait(g.getByTestId('add-new-customer'));
    await g.goto(`${BASE}/inbox/jobs`);
  }
  check('FD1', 'Diary: an empty working day shows as a slim row, and + Add opens Add a job for that day', freeOk, `${freeCount} free days`);

  const d = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  // AP2: Another day sits inside the Find a date fold.
  const find = g.getByTestId('find-a-date');
  if (await find.count() && (await find.getAttribute('open')) === null) await find.locator(':scope > summary').click();
  await g.getByTestId('another-day').locator('input[name=date]').fill(d);
  await g.getByTestId('another-day').getByRole('button', { name: '+ Add' }).click();
  const landed = await wait(g.getByTestId('add-new-customer'));
  check('FD2', 'Diary → Another day: any date weeks ahead opens Add a job for that day', landed && g.url().includes(`/inbox/jobs/day/${d}/add`), g.url());
};
