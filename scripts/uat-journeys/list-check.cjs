// LC: "Paste the message, get the day." The contractor's message goes in exactly as it came; "Check your list" shows
// what was found with anything unsure on top; Plan my day opens the route. Names and phones never leave the phone.
module.exports = async ({ BASE, b, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  await g.setViewportSize({ width: 390, height: 844 });
  const MESSAGE = `Morning Gary, jobs for you:

AM
JB10023
Mrs Jane Sample
14 Midmoor Road, Balham
SW12 0EN
07700 900123

JB10024
Bob Test
22 Nightingale Lane, Balham
SW12 8TB

PM
JB10025
Miss A Trial
3 Ramsden Road, Balham
SW12 8QX

Thanks`;
  const copy = async (t) => { await g.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin }); await g.evaluate((x) => navigator.clipboard.writeText(x), t); };

  // LC1: from the Today screen's link the box has the cursor; a tap on Paste reads the message; a second tap plans it.
  await g.goto(`${BASE}/inbox/route?new=1`);
  await wait(g.getByTestId('paste-list'));
  const focused = await g.waitForFunction(() => document.activeElement?.id === 'list-box', null, { timeout: 5000 }).then(() => true, () => false);
  await copy(MESSAGE);
  const sent = [];
  g.on('request', (r) => { if (r.method() === 'POST') sent.push(r.postData() ?? ''); });
  await g.getByTestId('paste-list').click();
  await wait(g.getByTestId('list-summary'));
  const summary = await g.getByTestId('list-summary').innerText().catch(() => '');
  const clean = (await g.getByTestId('unsure-jobs').count()) === 0;
  check('LC1', 'Add a list: the box is ready to type in; Paste reads a message with greetings, names and AM / PM headings as 3 jobs', focused && summary === '3 jobs · 2 AM · 1 PM' && clean, JSON.stringify({ focused, summary, clean }));

  await g.getByTestId('plan-day').click();
  await wait(g.getByTestId('next-stop'));
  const counts = await g.getByTestId('route-counts').innerText().catch(() => '');
  const page = await g.locator('main').innerText();
  check('LC2', 'Two taps from the message to the route, and no tenant name or phone number is sent or shown', /3 to go/.test(counts) && !/Jane|Bob|Trial|900123/.test(page) && sent.some((s) => /Midmoor/.test(s)) && !sent.some((s) => /Jane|Bob|Trial|900123|Morning Gary/.test(s)), counts);

  // LC3: anything unsure is on top and fixed in place: pick AM, add a postcode, remove (and undo).
  await g.goto(`${BASE}/inbox/route?new=1`);
  await wait(g.getByTestId('paste-list'));
  await g.locator('textarea[name=list]').fill('14 Midmoor Road, SW12 0EN, AM\n3 Ramsden Road, SW12 8QX\n22 Nightingale Lane, Balham, PM\n14 Midmoor Rd, SW12 0EN, AM');
  await g.getByTestId('check-list').click();
  const unsure = g.getByTestId('unsure-jobs');
  await wait(unsure);
  const before = await unsure.innerText();
  await unsure.getByTestId('job-row').filter({ hasText: 'Ramsden' }).getByRole('button', { name: 'PM', exact: true }).click();
  const night = unsure.getByTestId('job-row').filter({ hasText: 'Nightingale' });
  await night.getByRole('button', { name: 'Edit address' }).click();
  await unsure.locator('textarea').fill('Mrs Sample, 22 Nightingale Lane, Balham, sw12 8tb');
  await unsure.getByRole('button', { name: 'Save' }).click();
  await unsure.getByTestId('job-row').filter({ hasText: 'Midmoor' }).getByRole('button', { name: 'Remove' }).click();
  const gone = await g.getByTestId('list-summary').innerText();
  await g.getByRole('button', { name: 'Undo' }).click();
  const back = await g.getByTestId('list-summary').innerText();
  await unsure.getByTestId('job-row').filter({ hasText: 'Midmoor' }).getByRole('button', { name: 'Remove' }).click();
  const after = await unsure.innerText();
  check('LC3', 'Check your list: unsure jobs say why and are fixed in place – AM/PM in one tap, the address, Remove with Undo',
    /3 TO CHECK/i.test(before) && /AM or PM/.test(before) && /No postcode/.test(before) && /same address twice/.test(before) && /^3 jobs/.test(gone) && /^4 jobs/.test(back) && /All checked/i.test(after) && /22 Nightingale Lane, Balham, SW12 8TB/.test(after) && !/Mrs/.test(after), after.replace(/\s+/g, ' '));

  // LC4: the phone's back button returns to the message, still there.
  await g.goBack();
  const kept = await g.locator('textarea[name=list]').inputValue().catch(() => '');
  check('LC4', 'Back from the check goes to the message, which is still in the box', /Ramsden/.test(kept), kept.slice(0, 60));

  // LC5: not a list → says so kindly and keeps what was pasted.
  await g.locator('textarea[name=list]').fill('See you at the pub at 8, bring the ladder');
  await g.getByTestId('check-list').click();
  const alert = await g.getByRole('alert').first().innerText().catch(() => '');
  check('LC5', 'A message with no addresses gets a kind, specific answer and stays in the box', /couldn’t find any addresses/.test(alert) && /pub/.test(await g.locator('textarea[name=list]').inputValue()), alert);

  // LC6: the clipboard is off limits (some phones) → told how to paste by hand, with the box ready.
  await g.goto(`${BASE}/inbox/route`);
  await wait(g.getByTestId('paste-list'));
  await g.evaluate(() => { Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: () => Promise.reject(new Error('no')) }); });
  await g.getByTestId('paste-list').click();
  const how = await g.getByRole('alert').first().innerText().catch(() => '');
  const height = await g.evaluate(() => Math.max(document.getElementById('list-box').getBoundingClientRect().bottom, document.querySelector('[data-testid=paste-list]').getBoundingClientRect().bottom));
  check('LC6', 'If the phone won’t let us paste, it says to press and hold; the box and button fit on one screen', /press and hold in the box/.test(how) && height < 780, `${how} ${height}`);
};
