// AP7 booking: Book it, New job and Add a job share one look, open with a sensible day and time, fit their height
// budgets at 390×844, and end with one green line. Uses Sue Marsh (an SE13 caller from the demo data) and puts her
// back in the inbox afterwards.
module.exports = async ({ BASE, g, check, textsTo }) => {
  const wait = (loc, timeout = 10000) => loc.waitFor({ timeout }).then(() => true, () => false);
  const screens = () => g.evaluate(() => document.body.scrollHeight / 844);
  await g.setViewportSize({ width: 390, height: 844 });

  // Book it: who and what in one line each, a day and a time already picked, the text switch on, ≤ 1.3 screens.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Sue Marsh' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  await wait(g.getByText('Which day?'));
  const st = await g.evaluate(() => ({
    whoOneLine: !!document.querySelector('[data-testid=book-who]:not([open])') || !!document.querySelector('[data-testid=book-customer]'),
    what: document.querySelector('[data-testid=book-what]')?.textContent ?? '',
    day: [...document.querySelectorAll('input[name=date]')].find((x) => x.checked)?.value ?? document.querySelector('input[name=laterDate]')?.value ?? '',
    slot: document.querySelector('input[name=slot]:checked')?.value ?? '',
    dots: document.querySelectorAll('[data-testid=week-strip] [data-busy]').length,
    textOn: document.querySelector('[data-testid=text-switch] input')?.checked ?? false,
  }));
  const first = await g.getByTestId('suggestion').first().innerText().catch(() => '');
  const least = /Nothing else booked/.test(first) || /least driving/.test(await g.getByTestId('day-best').innerText().catch(() => ''));
  const bookScreens = await screens();
  check('AP7a', 'Book it: who and what as one line each, a day and time already picked (least driving on a busy day), dots on busy days, text switch on, ≤ 1.3 screens',
    st.whoOneLine && !!st.what && !!st.day && !!st.slot && st.dots > 0 && st.textOn && least && bookScreens <= 1.3,
    JSON.stringify({ ...st, least, screens: bookScreens.toFixed(2) }));

  // Change who: don't save her (so later journeys see the same customers). Then switch the text off, confirm, and get the one green line with See the day / Back to the diary – and no text.
  const before = (await textsTo('+447700900633')).length;
  if (await g.getByTestId('book-who').count()) {
    await g.getByTestId('book-who').locator('summary').click();
    await g.getByText('Just book it – don’t save them').click();
  }
  await g.getByTestId('text-switch').locator('input').uncheck();
  await g.getByTestId('confirm-booking').click();
  const smiled = await wait(g.getByTestId('just-booked'));
  const line = smiled ? await g.getByTestId('booking-box').innerText() : '';
  const after = (await textsTo('+447700900633')).length;
  check('AP7b', 'After booking: "Booked for … ✓" with See the day and Back to the diary; switched off, no text goes',
    /Booked for \w{3} \d+ \w{3}, .+ ✓/.test(line) && (await g.getByTestId('see-day').innerText()).startsWith('See the day') && after === before, line.slice(0, 80));
  // Put her back for anyone else.
  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await wait(g.getByRole('link', { name: 'Book it' }));

  // Add a job: + New customer as a secondary button, then groups, ≤ 1.5 screens.
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await g.goto(`${BASE}/inbox/jobs/day/${day}/add`);
  await wait(g.getByTestId('add-new-customer'));
  const addScreens = await screens();
  const secondary = await g.getByTestId('add-new-customer').evaluate((el) => !el.className.includes('bg-van'));
  // A regular with one home (a landlord's list of homes is longer by design).
  const href = await g.getByTestId('add-recent-customers').locator('a').evaluateAll((as) => as.find((a) => !/\+\d/.test(a.textContent))?.getAttribute('href') ?? null);
  check('AP7c', 'Add a job: + New customer is the secondary button, then the inbox, recent and A–Z groups, ≤ 1.5 screens',
    secondary && !!href && addScreens <= 1.5, `${addScreens.toFixed(2)} screens`);

  // New job for a regular (one home): the usual job picked, ≤ 1.2 screens; for someone new ≤ 1.8.
  const cust = new URL(href, BASE).searchParams.get('customer');
  await g.goto(`${BASE}/inbox/jobs/new?customer=${cust}`);
  await wait(g.getByTestId('picked-customer'));
  const kind = await g.evaluate(() => document.querySelector('input[name=kind]:checked')?.value ?? '');
  const tiles = await g.getByTestId('week-strip').locator('input[name=day]').count();
  const regScreens = await screens();
  const sideways = await g.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await g.goto(`${BASE}/inbox/jobs/new`);
  await wait(g.getByTestId('new-customer'));
  const newScreens = await screens();
  check('AP7d', 'New job: the usual job picked for a regular, a week of day tiles, nothing off the side; regular ≤ 1.2 screens, someone new ≤ 1.8',
    !!kind && tiles === 7 && !sideways && regScreens <= 1.2 && newScreens <= 1.8, JSON.stringify({ kind, tiles, sideways, regScreens: regScreens.toFixed(2), newScreens: newScreens.toFixed(2) }));
};
