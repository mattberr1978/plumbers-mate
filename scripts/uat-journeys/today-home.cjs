// TD: Today, the first screen (todayHome + oneDay). Logging in lands on it: a gas smell on top, the next job – own or
// contract, one list – then the next few jobs, then the private callers waiting. Uses its own page and caller 07700 900961 (Tina Today).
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

  // TD2 – a gas smell is the first thing under the header, then the next job, then the callers.
  const gas = g.getByTestId('today-gas');
  const list = g.getByTestId('today-next-job');
  const callers = g.getByTestId('today-callers');
  const top = async (loc) => (await loc.boundingBox())?.y ?? -1;
  const [gy, ly, cy] = [await top(gas), await top(list), await top(callers)];
  check('TD2', 'Today: the gas smell sits above the next job and is on the first screen; the callers come after', gy > 0 && gy < ly && gy < 300 && ly < cy, JSON.stringify({ gy, ly, cy }));

  // TD3 – callers: at most three, in the Callers page's own order, and See all says how many there are.
  // (Someone urgent he put off with Later still shows on Callers, not here or in the count, so allow for gaps between ours.)
  const names = await callers.getByTestId('today-caller').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const total = Number((/·\s*(\d+)/.exec(await one(callers.locator('h2'))) || [])[1]);
  await g.getByTestId('today-see-all').click();
  await wait(g.getByTestId('inbox-list'));
  const h1 = await one(g.locator('h1').first());
  const inList = await g.getByTestId('inbox-list').locator('li').filter({ hasNotText: 'Gas smell' }).locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const says = Number((/(\d+) to call back/.exec(await one(g.getByTestId('to-call-back'))) || [])[1]);
  check('TD3', 'Today: three callers at most, in the Callers page’s order, and "See all" opens Callers with the same count',
    names.length === 3 && names.every((h, i) => inList.includes(h) && (i === 0 || inList.indexOf(h) > inList.indexOf(names[i - 1]))) && total === says && h1 === 'Callers', JSON.stringify({ names, first: inList.slice(0, 3), total, says, h1 }));

  // TD4 – one day, one list: the next job (own or contract) is the first unfinished job on today's day page, with its
  // tag, and the jobs under it are tagged too.
  await g.goto(`${BASE}/inbox/today`);
  const state = await list.getAttribute('data-state');
  const nextHref = await g.getByTestId('open-next').getAttribute('href').catch(() => '');
  const tag = await one(g.getByTestId('today-next-tag'));
  const progress = await one(g.getByTestId('today-progress'));
  const tagsBelow = await g.getByTestId('today-day-jobs').getByTestId('job-tag').count();
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  await g.goto(`${BASE}/inbox/jobs/day/${day}`);
  await wait(g.getByTestId('round-stops'));
  const rows = await g.getByTestId('round-stops').locator('li').evaluateAll((ls) => ls.map((l) => ({ href: l.querySelector('a')?.getAttribute('href'), finished: /Done ✓|No access/.test(l.textContent), kind: l.dataset.kind })));
  const firstOpen = rows.find((r) => !r.finished)?.href;
  const kinds = [...new Set(rows.map((r) => r.kind))].sort().join(',');
  check('TD4', 'Today: the next job is the day page’s first unfinished job, tagged Private or with the contractor; the day mixes both kinds',
    state === 'going' && nextHref && nextHref === firstOpen && tag.length > 0 && tagsBelow > 0 && /^\d+ of \d+ done/.test(progress) && kinds === 'contract,private', JSON.stringify({ state, nextHref, firstOpen, tag, progress, kinds }));
  await g.goto(`${BASE}/inbox/today`);

  // TD5 – size and tap targets.
  await g.goto(`${BASE}/inbox/today`);
  const m = await g.evaluate(() => ({
    screens: document.body.scrollHeight / 844,
    wide: document.documentElement.scrollWidth,
    small: [...document.querySelectorAll('main a, main nav a')].filter((a) => a.getBoundingClientRect().height < 44).map((a) => a.textContent),
    tiny: [...document.querySelectorAll('main *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent),
  }));
  check('TD5', 'Today fits 1.6 phone screens in the demo (next job, the next few jobs, three callers), nothing sideways, every link at least 44px tall and no text under 13px', m.screens <= 1.6 && m.wide <= 390 && !m.small.length && !m.tiny.length, JSON.stringify(m));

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

  // TD8 – finish every contract job today: the day carries on with his own jobs, and the contractor's row has what it
  // earned and goes to the tally.
  const dayUrl = `${BASE}/inbox/jobs/day/${day}`;
  await g.goto(dayUrl);
  const routes = await g.getByTestId('day-contract').evaluateAll((as) => as.map((a) => a.getAttribute('href').replace(/\/tally$/, '')));
  let last = '';
  let taps = 0;
  for (const r of routes) {
    const href = `${BASE}${r}`;
    await g.goto(href);
    for (const next = g.getByTestId('next-stop'); (await wait(g.getByTestId('route-counts'))) && await next.count() && taps < 120; taps++) {
      last = await next.locator('a').first().getAttribute('href');
      await next.getByRole('button', { name: 'Done ✓' }).click();
      const id = last.split('/').pop();
      await g.waitForURL((u) => u.search.includes(id) || u.pathname !== new URL(href).pathname, { timeout: 15000 });
      if (new URL(g.url()).pathname !== new URL(href).pathname) break;
    }
  }
  // Every job has an outcome: done plus no access makes the total.
  const finishedAll = (t) => { const m = /(\d+) of (\d+) done(?: · (\d+) no access)?/.exec(t); return !!m && Number(m[1]) + Number(m[3] ?? 0) === Number(m[2]); };
  await g.goto(`${BASE}/inbox/today`);
  const kindAfter = await list.getAttribute('data-kind');
  const stateAfter = await list.getAttribute('data-state');
  await g.goto(dayUrl);
  const row = g.getByTestId('day-contract').first();
  const rowText = await one(row);
  const on = await row.getAttribute('href').catch(() => '');
  check('TD8', 'Contract jobs all done: Today moves on to his own jobs (or the day is done), and the contractor’s row shows what it earned and opens the tally',
    (stateAfter === 'finished' || kindAfter === 'private') && finishedAll(rowText) && /£\d/.test(rowText) && /^\/inbox\/route\/[0-9a-f-]{36}\/tally$/.test(on), JSON.stringify({ stateAfter, kindAfter, rowText, on, taps }));

  // TD9 – undo one and it's back on the day, not done. (Picked from the day page: the last stop tapped above may have
  // moved on to the tally, so its link isn't a reliable way back.)
  await g.goto(dayUrl);
  const doneJob = await g.getByTestId('contract-job').filter({ hasText: 'Done ✓' }).first().locator('a').first().getAttribute('href');
  await g.goto(`${BASE}${doneJob}`);
  await g.locator('form:has(input[name=status][value=todo]) button').click();
  await wait(g.getByText('To do', { exact: true }).first());
  await g.goto(dayUrl);
  const again = await one(g.getByTestId('day-contract').first());
  check('TD9', 'Undoing a contract job puts it back on the day', /(\d+) of (\d+) done/.test(again) && !finishedAll(again), again);
  await g.context().close();
};
