// U3: simplify quick wins – the job page names the problem and says the words once, a calmer inbox top with
// + New job in the header, one answerphone switch (not on More), and phone numbers as people write them.
// Uses the demo gas-smell voicemail from 07700 900604 (no name, SE13) – it doesn't change it.
module.exports = async ({ BASE, g, check }) => {
  // Find the demo gas-smell job by opening each inbox row until its words show.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').waitFor({ timeout: 10000 }).catch(() => {});
  const hrefs = [...new Set(await g.locator('[data-testid="inbox-list"] li a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))];
  let jobHref = null;
  let mainText = '';
  let heading = '';
  for (const href of hrefs) {
    await g.goto(`${BASE}${href}`);
    const main = g.locator('main');
    await main.waitFor({ timeout: 10000 });
    const t = await main.innerText();
    if (t.includes('smell gas in the kitchen')) {
      jobHref = href;
      mainText = t;
      heading = (await g.locator('h1').first().locator('xpath=preceding-sibling::p[1]').innerText().catch(() => '')).trim();
      break;
    }
  }
  // The reader's one-line summary quotes "I can smell gas…" on purpose; "I've opened the windows I'm at" is only in their own words,
  // which used to show twice (the simulated voicemail box and "What they said").
  const once = mainText.split("I've opened the windows I'm at").length === 2;
  const name = jobHref ? (await g.locator('h1').first().innerText()).trim() : '';
  check('UX1', 'Job page: the gas-smell voicemail is headed "Gas smell", the caller is "Caller in SE13" and their words show once (not twice)',
    !!jobHref && heading === 'Gas smell' && name === 'Caller in SE13' && once, `found ${!!jobHref}, heading "${heading}", name "${name}", once ${once}`);

  // UX2 – no "This week" card with no missed calls, + New job in the header, no floating +, no switch on More.
  await g.goto(`${BASE}/inbox`);
  await g.locator('header').first().waitFor({ timeout: 10000 });
  const weekCards = await g.getByTestId('week-card').count();
  const headerNewJob = await g.locator('header').getByRole('link', { name: '+ New job' }).count();
  const newJobs = await g.getByTestId('new-job').count();
  const headerSwitch = await g.locator('header').getByRole('switch', { name: 'Answerphone' }).count();
  await g.goto(`${BASE}/inbox/more`);
  await g.getByRole('heading', { name: 'More', exact: true }).waitFor({ timeout: 10000 });
  const moreSwitch = await g.getByRole('switch', { name: 'Answerphone' }).count();
  const hoursRow = await g.getByRole('link', { name: /Working hours/ }).innerText();
  check('UX2', 'Inbox: no "This week" card with no missed calls; "+ New job" in the header (no floating +); the answerphone switch is on the Inbox, not on More',
    weekCards === 0 && headerNewJob === 1 && newJobs === 1 && headerSwitch === 1 && moreSwitch === 0 && !/Calls ring you:/.test(hoursRow),
    `week cards ${weekCards}, header new job ${headerNewJob}, new-job ${newJobs}, header switch ${headerSwitch}, More switch ${moreSwitch}, row "${hoursRow.replace(/\s+/g, ' ')}"`);

  // UX3 – Book it for a no-name caller shows the number as people write it.
  let bookHeader = '';
  if (jobHref) {
    await g.goto(`${BASE}${jobHref}/book`);
    const h = g.locator('header').first();
    await h.waitFor({ timeout: 10000 });
    bookHeader = await h.innerText();
  }
  check('UX3', 'Book it for a no-name caller: the header shows 07700 900604, not +447700900604',
    !!bookHeader && !/\+44/.test(bookHeader) && /07700 900604/.test(bookHeader), bookHeader.replace(/\s+/g, ' ').slice(0, 120));
};
