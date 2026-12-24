// Working the list with one thumb, and the end-of-day tally (feature dayTally). Uses its own three-address list from
// weeks ago, and undoes what it moves, so the demo's list for today is left as it was.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  await g.setViewportSize({ width: 390, height: 844 });

  // DT1: today's list – every button for the next stop is on screen above the tab bar, and big.
  await g.goto(`${BASE}/inbox/route`);
  await g.getByTestId('route-days').getByRole('link').first().click();
  const next = g.getByTestId('next-stop');
  await wait(next);
  const fit = await g.evaluate(() => {
    const bar = document.querySelector('nav[aria-label=Main]').getBoundingClientRect().top;
    const btns = [...document.querySelectorAll('[data-testid=next-stop] button, [data-testid=next-stop] a')].map((e) => ({ t: e.textContent.trim(), b: e.getBoundingClientRect() }));
    const own = document.querySelector('[data-testid=own-customers]')?.getBoundingClientRect().bottom ?? 0;
    return { bar, own, scrolled: window.scrollY, btns: btns.map((x) => ({ t: x.t, bottom: Math.round(x.b.bottom), h: Math.round(x.b.height) })) };
  });
  const btn = (t) => fit.btns.find((b) => b.t === t);
  check('DT1', 'The list: Directions, Done, No access and Later all sit above the tab bar without scrolling, Done and No access at least 70px tall',
    fit.scrolled === 0 && ['Directions', 'Done ✓', 'No access', 'Later'].every((t) => btn(t) && btn(t).bottom < fit.bar) && btn('Done ✓').h >= 70 && btn('No access').h >= 70, JSON.stringify(fit));
  check('DT2', 'The list: his own customers waiting is one line above the tab bar, and lateness is said once, not in red on every row',
    fit.own > 0 && fit.own <= fit.bar && (await g.getByTestId('route-order').locator('.text-alarm').count()) === 0 && (await g.getByTestId('late-note').count()) <= 1, String(fit.own));

  // DT3: a list of three for the contract – one tap No access moves on, with Undo and "Add a reason or photo".
  const day = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);
  await g.goto(`${BASE}/inbox/route`);
  if (!(await g.locator('textarea[name=list]').isVisible())) await g.getByTestId('new-list-fold').locator('summary').click();
  await g.locator('textarea[name=list]').fill('DT9001, 101 Ravenslea Road, SW12 8RT, AM\nDT9002, 102 Ravenslea Road, SW12 8RT, AM, repair\nDT9003, 103 Ravenslea Road, SW12 8RT, PM');
  await g.locator('input[name=day]').fill(day);
  await g.getByRole('button', { name: /Plan my day|Check/ }).first().click();
  await wait(next);
  const list = g.url().split('?')[0];
  const first = await next.locator('a').first().innerText();
  await next.getByRole('button', { name: 'No access' }).click();
  const strip = g.getByTestId('just-marked');
  await wait(strip);
  const said = await strip.innerText();
  const second = await next.locator('a').first().innerText();
  check('DT3', 'One tap on No access saves it, moves to the next stop, and offers Undo and "Add a reason or photo"',
    first !== second && /No access ✕/.test(said) && /Undo/.test(said) && /Add a reason or photo/.test(said), said.replace(/\s+/g, ' '));

  // DT4: part-way through – the tally says not done, moves them on once however often it's tapped, and Undo takes it back.
  await next.getByRole('button', { name: 'Done ✓' }).click();
  await g.waitForURL(/last=/); await wait(g.getByText('Done ✓', { exact: false }).first());
  await g.goto(`${list}/tally`);
  await wait(g.getByTestId('finish-early'));
  const totals = (await g.getByTestId('tally-totals').innerText()).replace(/\s+/g, ' ');
  await g.getByTestId('finish-early').dblclick();
  const moved = g.getByTestId('moved');
  await wait(moved);
  const movedText = (await moved.innerText()).replace(/\s+/g, ' ');
  await moved.getByRole('link', { name: 'See that list' }).click();
  await wait(g.getByTestId('route-counts'));
  const copies = await g.getByText(/^10\d Ravenslea Road/).count();
  await g.goto(list);
  const early = await g.getByTestId('route-finished').innerText().catch(() => '');
  await g.getByRole('button', { name: 'Carry on with this list' }).click();
  const back = await wait(next);
  check('DT4', 'Finish early: the one not reached moves to the next working day once (even on a double tap), stays "not done" here, and can be taken back',
    /1 done 1 no access 1 not done/.test(totals) && /1 moved to/.test(movedText) && copies === 1 && /Finished for today/.test(early) && back, JSON.stringify({ totals, movedText, copies, early }));

  // DT5: the last stop leads to the tally: what it should pay, and text for the portal with refs, results and totals.
  await next.getByRole('button', { name: 'Done ✓' }).click();
  await wait(g.getByTestId('see-your-day'));
  await g.getByTestId('see-your-day').click();
  await wait(g.getByTestId('copy-portal'));
  await g.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await g.getByTestId('copy-portal').click();
  const copied = await wait(g.getByText('Copied ✓ Now paste it in the portal'), 3000);
  const text = copied ? await g.evaluate(() => navigator.clipboard.readText()) : '';
  const pay = await g.getByTestId('tally-pay').innerText().catch(() => '');
  check('DT5', 'All done → "See your day" → Copy for the portal: refs, addresses, results with times, and totals before and after CIS; the word invoice is nowhere',
    /DONE \(2\)/.test(text) && /NO ACCESS \(1\)/.test(text) && /DT9002 - 102 Ravenslea Road, SW12 8RT - Repair - (Done|No access) .*\d\d:\d\d/.test(text) && /Total before CIS: £/.test(text) && /Total after CIS: £/.test(text) && /before 20% CIS/.test(pay) && !/invoice/i.test(text + await g.locator('main').evaluate((m) => [...m.querySelectorAll('section')].map((s) => s.innerText).join(' '))),
    text.slice(0, 200) || pay);

  // DT6: then who to ring back – up to three, with a call link, and See all.
  const ring = g.getByTestId('ring-back');
  const calls = await ring.locator('a[href^="tel:"]').count();
  check('DT6', 'Your day ends with up to 3 private callers to ring, with call links and "See all"', calls >= 1 && calls <= 3 && (await ring.getByRole('link', { name: /^See all/ }).count()) === 1, String(calls));
};
