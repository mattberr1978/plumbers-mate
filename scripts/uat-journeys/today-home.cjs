// TD: Today, the first screen (todayHome). Logging in lands on it: a gas smell on top, the contract list with its next
// stop, the private callers waiting, today's own jobs. Uses its own page and caller 07700 900961 (Tina Today).
// It finishes today's demo lists (all but one stop), which no journey after this one uses.
module.exports = async ({ BASE, b, sim, check, setCaller, setTime, text }) => {
  const g = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  const squash = (s) => s.replace(/\s+/g, ' ').trim();
  const one = (loc) => loc.innerText().then(squash, () => '');

  // TD1 – log in → Today, lit in the bar.
  await g.goto(`${BASE}/login`);
  await g.getByRole('button', { name: 'Open Gary Gas’s inbox' }).click();
  const landed = await wait(g.getByRole('heading', { level: 1, name: 'Today', exact: true })) && new URL(g.url()).pathname === '/inbox/today';
  const nav = g.getByRole('navigation', { name: 'Main' });
  const lit = (await one(nav.locator('[aria-current="page"]'))).replace(/\d+/g, '').trim();
  check('TD1', 'Logging in opens Today, and Today is lit in the bottom bar', landed && lit === 'Today', `${g.url()} | ${lit}`);

  // TD2 – a gas smell is the first thing under the header, then the contract list, then the callers.
  const gas = g.getByTestId('today-gas');
  const list = g.getByTestId('today-list');
  const callers = g.getByTestId('today-callers');
  const top = async (loc) => (await loc.boundingBox())?.y ?? -1;
  const [gy, ly, cy] = [await top(gas), await top(list), await top(callers)];
  check('TD2', 'Today: the gas smell sits above the contract list and is on the first screen; the callers come after', gy > 0 && gy < ly && gy < 300 && ly < cy, JSON.stringify({ gy, ly, cy }));

  // TD3 – callers: at most three, in the Callers page's own order, and See all says how many there are.
  // (Someone urgent he put off with Later still shows on Callers, not here or in the count, so allow for gaps between ours.)
  const names = await callers.getByTestId('today-caller').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const total = Number((/(\d+) to call back/i.exec(await one(callers.locator('h2'))) || [])[1]);
  await g.getByTestId('today-see-all').click();
  await wait(g.getByTestId('inbox-list'));
  const h1 = await one(g.locator('h1').first());
  const inList = await g.getByTestId('inbox-list').locator('li').filter({ hasNotText: 'Gas smell' }).locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const says = Number((/(\d+) to call back/.exec(await one(g.getByTestId('to-call-back'))) || [])[1]);
  check('TD3', 'Today: three callers at most, in the Callers page’s order, and "See all" opens Callers with the same count',
    names.length === 3 && names.every((h, i) => inList.includes(h) && (i === 0 || inList.indexOf(h) > inList.indexOf(names[i - 1]))) && total === says && h1 === 'Callers', JSON.stringify({ names, first: inList.slice(0, 3), total, says, h1 }));

  // TD4 – the next stop is the list's own next stop, one tap away.
  await g.goto(`${BASE}/inbox/today`);
  const state = await list.getAttribute('data-state');
  const address = await one(g.getByTestId('today-next'));
  const progress = await one(g.getByTestId('today-progress'));
  const maps = await list.getByRole('link', { name: 'Directions' }).getAttribute('href').catch(() => '');
  await list.getByRole('link', { name: 'Open next stop' }).click();
  await wait(g.getByTestId('next-stop'));
  const onList = await one(g.getByTestId('next-stop').locator('a').first());
  check('TD4', 'Today: the contract list shows its next stop and progress; Open next stop lands on that same stop; Directions goes there',
    state === 'going' && address && address === onList && /^\d+ of \d+ done/.test(progress) && maps.includes(encodeURIComponent(address)), JSON.stringify({ state, address, onList, progress, maps }));

  // TD5 – size and tap targets.
  await g.goto(`${BASE}/inbox/today`);
  const m = await g.evaluate(() => ({
    screens: document.body.scrollHeight / 844,
    wide: document.documentElement.scrollWidth,
    small: [...document.querySelectorAll('main a, main nav a')].filter((a) => a.getBoundingClientRect().height < 44).map((a) => a.textContent),
    tiny: [...document.querySelectorAll('main *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent),
  }));
  check('TD5', 'Today fits 1.3 phone screens in the demo, nothing sideways, every link at least 44px tall and no text under 13px', m.screens <= 1.3 && m.wide <= 390 && !m.small.length && !m.tiny.length, JSON.stringify(m));

  // TD6 – the answerphone switch works from here (and is put back).
  const sw = g.getByRole('switch', { name: 'Answerphone' });
  const was = await sw.getAttribute('aria-checked').catch(() => null);
  let flipped = false;
  if (was !== null) {
    await sw.click();
    flipped = await wait(g.locator(`[role=switch][aria-checked="${was === 'true' ? 'false' : 'true'}"]`));
    await sw.click();
    await wait(g.locator(`[role=switch][aria-checked="${was}"]`));
  }
  check('TD6', 'Today: the answerphone switch flips in place', flipped && new URL(g.url()).pathname === '/inbox/today', `was ${was}`);

  // TD7 – someone the app really texted back says so. Sent now, as frail with no heat, so it's among the first three.
  const before = await sim.locator('input[type=datetime-local]').inputValue().catch(() => '');
  const [d, t] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).split(' ');
  await setTime(`${d}T${t}`);
  await setCaller('07700 900961');
  await text('Hi it’s Tina Today, no heating and my mum is 84 and frail, 4 Lee Road SE12 8AA');
  if (before) await setTime(before);
  await g.goto(`${BASE}/inbox/today`);
  const tina = await one(g.getByTestId('today-caller').filter({ hasText: 'Tina Today' }));
  const others = (await g.getByTestId('today-caller').filter({ hasNotText: 'Tina Today' }).allInnerTexts()).map(squash);
  check('TD7', 'Today: a caller who got a text back says "Texted back ✓"', /Texted back ✓/.test(tina), JSON.stringify({ tina, others }));

  // TD8 – every list for today finished: List done, what it earned, and the way on.
  let last = '';
  let taps = 0;
  for (let lists = 0; lists < 6; lists++) {
    await g.goto(`${BASE}/inbox/today`);
    const open = list.getByRole('link', { name: 'Open next stop' });
    if (!(await open.count())) break;
    const href = `${BASE}${await open.getAttribute('href')}`;
    await g.goto(href);
    for (const next = g.getByTestId('next-stop'); (await wait(g.getByTestId('route-counts'))) && await next.count() && taps < 120; taps++) {
      last = await next.locator('a').first().getAttribute('href');
      await next.getByRole('button', { name: 'Done ✓' }).click();
      const id = last.split('/').pop();
      // Finishing the last one may move on to the tally instead of staying on the list.
      await g.waitForURL((u) => u.search.includes(id) || u.pathname !== new URL(href).pathname, { timeout: 15000 });
      if (new URL(g.url()).pathname !== new URL(href).pathname) break;
    }
  }
  const doneState = await list.getAttribute('data-state');
  const doneText = await one(list);
  const earned = await one(g.getByTestId('today-earned'));
  const on = await g.getByTestId('today-tally').first().getAttribute('href').catch(() => '');
  const doneScreens = await g.evaluate(() => document.body.scrollHeight / 844);
  if (process.env.SHOTS) await g.screenshot({ path: `${process.env.SHOTS}/today-finished.png`, fullPage: true });
  check('TD8', 'Today with the list finished: "done ✓", what it earned, and a link to the tally', doneState === 'finished' && /done ✓/.test(doneText) && /^£\d/.test(earned) && /^\/inbox\/route\/[0-9a-f-]{36}\/tally$/.test(on) && doneScreens <= 1.3, JSON.stringify({ doneState, doneText, earned, on, doneScreens, taps }));

  // TD9 – undo one and it's back.
  await g.goto(`${BASE}${last}`);
  await g.locator('form:has(input[name=status][value=todo]) button').click();
  await wait(g.getByText('To do', { exact: true }).first());
  await g.goto(`${BASE}/inbox/today`);
  check('TD9', 'Undoing a stop brings the list back to Today', (await list.getAttribute('data-state')) === 'going' && (await one(g.getByTestId('today-next'))).length > 0, await one(g.getByTestId('today-progress')));
  await g.context().close();
};
