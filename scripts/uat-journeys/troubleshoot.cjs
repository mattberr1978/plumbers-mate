// Z1 remote troubleshooting: a low-pressure fix by phone (Tess Shoot, 07700 900981) and a gas-smell stop (Gus Stop, 07700 900982).
// The safety questions always come first; texts are one tap; the outcome is kept on the enquiry.
module.exports = async ({ BASE, g, check, textsTo }) => {
  const enquire = async (name, phone, message) => {
    const page = await g.context().newPage();
    await page.goto(`${BASE}/site/gary-gas`);
    await page.locator('input[name=name]').fill(name);
    await page.locator('input[name=phone]').fill(phone);
    await page.locator('input[name=postcode]').fill('SE12 8AA');
    await page.locator('select[name=jobType]').selectOption('no_heat');
    await page.locator('textarea[name=message]').fill(message);
    await page.getByRole('button', { name: /^Send to/ }).click();
    await page.getByRole('status').waitFor({ timeout: 15000 });
    await page.close();
  };
  const openEnquiry = async (name) => {
    await g.goto(`${BASE}/inbox?all=1`);
    await g.getByTestId('inbox-list').locator('li').filter({ hasText: name }).first().locator('a').first().click();
    await g.waitForURL(/\/inbox\/[0-9a-f-]{36}$/, { timeout: 10000 });
  };
  const heading = async () => (await g.getByTestId('ts-step').locator('h2').innerText({ timeout: 5000 }).catch(() => '')) || '';
  // Tap an answer and wait for the next question (or the end screen).
  const answer = async (label) => {
    const before = await heading();
    await g.getByTestId('ts-step').getByRole('button', { name: label, exact: true }).click();
    await g.waitForFunction((b) => {
      const end = document.querySelector('[data-testid=ts-end]');
      const h = document.querySelector('[data-testid=ts-step] h2');
      return !!end || (h && h.textContent !== b);
    }, before, { timeout: 10000 }).catch(() => {});
  };

  // ---- Low pressure, fixed by phone ----
  await enquire('Tess Shoot', '07700 900981', 'Boiler has stopped, no heating or hot water this morning');
  await openEnquiry('Tess Shoot');
  const btn = g.getByTestId('troubleshoot');
  const hasBtn = await btn.isVisible().catch(() => false);
  check('RF1', 'Troubleshoot: a no-heat enquiry has a Troubleshoot button', hasBtn);
  await btn.click().catch(() => {});
  await g.waitForURL(/\/troubleshoot$/, { timeout: 10000 }).catch(() => {});

  const first = await heading();
  const safetyBadge = await g.getByTestId('ts-step').getByText('Safety first').isVisible().catch(() => false);
  const prog = (await g.getByTestId('ts-progress').innerText().catch(() => '')) || '';
  check('RF2', 'Troubleshoot: always starts with the safety check "Can they smell gas?", Yes / No / Not sure and a progress line',
    first === 'Can they smell gas?' && safetyBadge && prog.includes('Safety check 1 of 4') && await g.getByRole('button', { name: 'Not sure', exact: true }).isVisible().catch(() => false), `${first} | ${prog}`);

  const asked = [];
  for (let i = 0; i < 4; i++) { asked.push(await heading()); await answer('No'); }
  for (const label of ['Yes', 'Yes', 'Yes']) { asked.push(await heading()); await answer(label); }
  const atTopUp = await heading();
  check('RF3', 'Troubleshoot: gas → CO → leaks → vulnerable, then gas supply, power, pressure gauge, filling loop',
    /smell gas/.test(asked[0]) && /CO alarm/.test(asked[1]) && /leaking/.test(asked[2]) && /vulnerable/.test(asked[3]) && /gas appliances/.test(asked[4]) && /light or display/.test(asked[5]) && /pressure gauge below 1/.test(asked[6]) && /filling loop/.test(atTopUp),
    JSON.stringify([...asked, atTopUp]).slice(0, 400));

  // Back goes one question back; answering again returns.
  await g.getByRole('button', { name: '‹ Back' }).click();
  await g.waitForFunction(() => /pressure gauge/.test(document.querySelector('[data-testid=ts-step] h2')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  const back = await heading();
  const textBox = g.getByTestId('ts-text').locator('textarea');
  const draft = await textBox.inputValue().catch(() => '');
  await g.getByRole('button', { name: 'Send text' }).click().catch(() => {});
  await g.getByText('Sent ✓').waitFor({ timeout: 10000 }).catch(() => {});
  const t1 = JSON.stringify(await textsTo('+447700900981'));
  check('RF4', 'Troubleshoot: Back works; one-tap polite text "Hi Tess, it’s Gary. Could you check the pressure gauge…" ending "stop and leave it for Gary."',
    /pressure gauge/.test(back) && /^Hi Tess, it’s Gary\. Could you check the pressure gauge/.test(draft) && t1.includes('Could you check the pressure gauge') && t1.includes('If you’re unsure at any point, stop and leave it for Gary.'), `${back} | ${draft.slice(0, 120)}`);

  await answer('Yes');
  await answer('Yes');
  const end = (await g.getByTestId('ts-end').innerText().catch(() => '')) || '';
  await g.getByTestId('ts-finish').locator('input[name=note]').first().fill('Topped up to 1.2 bar');
  await g.getByRole('button', { name: 'Fixed by phone' }).click();
  await g.getByTestId('ts-outcome').waitFor({ timeout: 10000 }).catch(() => {});
  const outcome = (await g.getByTestId('ts-outcome').innerText().catch(() => '')) || '';
  const timeline = (await g.getByTestId('ts-timeline').innerText().catch(() => '')) || '';
  const t2 = JSON.stringify(await textsTo('+447700900981'));
  check('RF5', 'Troubleshoot: low pressure fixed by phone – customer gets "Glad that’s sorted", outcome and timeline kept',
    /Sounds sorted/.test(end) && /Fixed by phone/.test(outcome) && /Topped up to 1\.2 bar/.test(outcome) && /Can they smell gas\? – No/.test(timeline) && /Text sent/.test(timeline) && t2.includes('Glad that’s sorted – any problems, just reply here'),
    `${outcome.slice(0, 120)} | ${timeline.slice(0, 160)}`);

  await g.getByRole('link', { name: /Back to Tess Shoot/ }).click();
  await g.getByTestId('ts-summary').waitFor({ timeout: 10000 }).catch(() => {});
  const summary = (await g.getByTestId('ts-summary').innerText().catch(() => '')) || '';
  check('RF6', 'Troubleshoot: the enquiry shows "Troubleshoot: Fixed by phone" and what was ruled out', /Troubleshoot: Fixed by phone/.test(summary) && /Gas supply OK/.test(summary), summary.slice(0, 200));

  // ---- Gas smell: stop ----
  await enquire('Gus Stop', '07700 900982', 'No heating since last night, boiler shows nothing');
  await openEnquiry('Gus Stop');
  await g.getByTestId('troubleshoot').click().catch(() => {});
  await g.waitForURL(/\/troubleshoot$/, { timeout: 10000 }).catch(() => {});
  await answer('Yes');
  const stop = (await g.getByTestId('ts-end').innerText().catch(() => '')) || '';
  const stopDraft = await g.getByTestId('ts-text').locator('textarea').inputValue().catch(() => '');
  await g.getByRole('button', { name: 'Send text' }).click().catch(() => {});
  await g.getByText('Sent ✓').waitFor({ timeout: 10000 }).catch(() => {});
  const t3 = JSON.stringify(await textsTo('+447700900982'));
  const noMoreQuestions = !(await g.getByTestId('ts-step').isVisible().catch(() => false));
  check('RF7', 'Troubleshoot: a gas smell stops the guide and texts the emergency advice with 0800 111 999',
    /Stop – gas smell/.test(stop) && noMoreQuestions && /0800 111 999/.test(stopDraft) && t3.includes('National Gas Emergency Service on 0800 111 999'), stop.slice(0, 200));

  await g.getByRole('link', { name: /Back to Gus Stop/ }).click();
  await g.waitForURL(/\/inbox\/[0-9a-f-]{36}$/, { timeout: 10000 }).catch(() => {});
  const page = (await g.locator('main').innerText().catch(() => '')) || '';
  check('RF8', 'Troubleshoot: the enquiry is now marked as a gas smell', /They mentioned a gas smell/.test(page) && /Gas smell/i.test(page), page.slice(0, 200));
};
