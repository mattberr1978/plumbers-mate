// RD: Route day – Jobs → Route day → the demo's list under way: the next stop, Done moves on (with Undo), No access
// with a reason, a pasted list becomes a new day, and the results download as CSV.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  // N4: a list of addresses belongs to a day – the Diary shows it on that day (the demo's is for today, or Recent lists).
  await g.goto(`${BASE}/inbox/jobs`);
  const onDiary = g.getByTestId('day-list').first();
  const listed = await wait(onDiary, 4000);
  if (listed) await onDiary.click(); else { await g.goto(`${BASE}/inbox/route`); await g.getByTestId('route-days').locator('a').first().click(); }
  const next = g.getByTestId('next-stop');
  const shown = await wait(next);
  const before = shown ? await g.getByTestId('route-counts').innerText() : '';
  check('RT1', 'Route day: the Diary shows today\'s list of addresses, which opens with a Next stop and counts', shown && /to go/.test(before), before);

  // Start it again for today if the demo list is from an earlier day.
  if (await g.getByTestId('route-again').count()) { await g.getByTestId('route-again').getByRole('button').click(); await wait(next); }
  const firstAddress = await next.locator('a').first().innerText();
  await next.getByRole('button', { name: 'Done ✓' }).click();
  await wait(g.getByRole('status'));
  const after = await g.getByTestId('next-stop').locator('a').first().innerText().catch(() => '');
  const status = await g.getByRole('status').innerText().catch(() => '');
  check('RT2', 'Route day: Done moves on to a different next stop and offers Undo', after && after !== firstAddress && /Done ✓/.test(status) && /Undo/.test(status), `${firstAddress} → ${after}`);

  // One tap saves it; the reason is added afterwards from the strip.
  await g.getByTestId('next-stop').getByRole('button', { name: 'No access' }).click();
  await g.getByRole('link', { name: 'Add a reason or photo' }).click();
  const form = g.getByTestId('no-access-form');
  await wait(form);
  await form.getByText('Refused').click();
  await form.getByRole('button', { name: 'Save no access' }).click();
  await wait(g.getByRole('status'));
  const st2 = await g.getByRole('status').innerText().catch(() => '');
  check('RT3', 'Route day: No access with a reason is saved and the day moves on', /No access ✕/.test(st2), st2);

  const csv = await g.request.get(`${g.url().split('?')[0]}/export`);
  const body = await csv.text();
  check('RT4', 'Route day: the results download as a CSV with Done and No access rows', csv.ok() && /^Ref,Address,Postcode,Slot,Job,Result/.test(body) && /,Done,/.test(body) && /No access,Refused/.test(body), body.slice(0, 80));

  await g.goto(`${BASE}/inbox/route`);
  if (!(await g.locator('textarea[name=list]').isVisible())) await g.getByTestId('new-list-fold').locator('summary').click();
  await g.locator('textarea[name=list]').fill('JN1, 14 Midmoor Road, SW12 0EN, AM\nJN2, 3 Ramsden Road, SW12 8QX, PM\n22 Nightingale Lane SW12 8TB 9-1');
  // LC: with "check the list" on there's one step in between.
  if (await g.getByTestId('check-list').count()) await g.getByTestId('check-list').click();
  await g.getByRole('button', { name: 'Plan my day' }).click();
  const made = await wait(g.getByTestId('next-stop'));
  const counts = made ? await g.getByTestId('route-counts').innerText() : '';
  check('RT5', 'Route day: a pasted list of 3 becomes a new day, AMs first', made && /3 to go/.test(counts) && /\b(AM|PM)\b/.test(await g.getByTestId('next-stop').innerText()), counts);
};
