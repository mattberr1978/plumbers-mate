// Gary adds his Google review link, taps Done on a job, and the customer gets one review text the next morning at 10am.
// Tapping Done uses the real clock (the simulator's pretend time only drives the cron), so the pretend times below are relative to now.
const londonLocal = (d) => {
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${f.year}-${f.month}-${f.day}T${f.hour}:${f.minute}`;
};

module.exports = async ({ BASE, g, check, setCaller, setTime, text, textsTo, sim }) => {
  await g.goto(`${BASE}/inbox/settings`);
  await g.locator('summary', { hasText: 'My own hours' }).click();
  await g.getByLabel('Google review link').fill('https://g.page/r/gary-demo/review');
  await g.getByRole('button', { name: 'Save hours' }).click();
  await g.getByText('Saved.').waitFor({ timeout: 10000 });

  await setTime('2026-12-02T10:00');
  await setCaller('07700 900921');
  await text('Hi, can Gary service my boiler? Review-journey customer, SE6 1AA');
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').locator('a', { hasText: 'Review-journey customer' }).first().click();
  await g.getByRole('button', { name: 'Done', exact: true }).click();
  await g.getByText('Done').first().waitFor({ timeout: 10000 });

  await setTime(londonLocal(new Date()));
  await sim.getByRole('button', { name: 'Send review texts' }).click();
  await sim.waitForTimeout(1500);
  const tooEarly = (await textsTo('+447700900921')).filter((x) => /Google review/.test(x));

  await setTime(londonLocal(new Date(Date.now() + 2 * 24 * 3600 * 1000)));
  await sim.getByRole('button', { name: 'Send review texts' }).click();
  await sim.waitForTimeout(1500);
  await sim.getByRole('button', { name: 'Send review texts' }).click();
  await sim.waitForTimeout(1500);
  const sent = (await textsTo('+447700900921')).filter((x) => /Google review/.test(x));
  check('RV1', 'Review request: Done → one review text the next morning with Gary\'s link, none the same evening, never twice',
    tooEarly.length === 0 && sent.length === 1 && sent[0].includes('https://g.page/r/gary-demo/review') && sent[0].includes('Thanks for choosing'),
    JSON.stringify({ early: tooEarly.length, sent: sent.length }));
};
