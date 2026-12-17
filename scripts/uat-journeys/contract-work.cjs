// CW: contract work. The demo has a made-up contractor (Meridian Heating) whose lists Gary works: £24 an LGSR, CIS 20%.
// Last week's remittance came in £24 short; one of today's addresses had no access last week.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);

  // CW1: More → Contract work → the contract: week by week, last week flagged short, CIS by tax month.
  await g.goto(`${BASE}/inbox/more`);
  await g.getByRole('link', { name: /Contract work/ }).click();
  await wait(g.getByTestId('contracts'));
  await g.getByTestId('contracts').getByRole('link', { name: /Meridian Heating/ }).click();
  await wait(g.getByTestId('pay-weeks'));
  const weeks = await g.getByTestId('pay-week').allInnerTexts();
  const checks = await g.getByTestId('pay-check').allInnerTexts();
  check('CW1', 'Contract work: each week shows gross − CIS = what should come; a short remittance says "Short by £24.00"; CIS by tax month is listed',
    weeks.length >= 2 && weeks.some((w) => /£\d+\.\d\d gross − £\d+\.\d\d CIS = £\d+\.\d\d to come/.test(w)) && checks.some((c) => /Short by £24\.00/.test(c)) && checks.some((c) => /Paid right/.test(c)) && (await g.getByTestId('cis-months').count()) === 1,
    JSON.stringify({ weeks: weeks.map((w) => w.replace(/\s+/g, ' ').slice(0, 80)), checks }));

  // CW2: today's list is the contract's – it shows what's been earned, the job type, and that an address is a 2nd attempt.
  await g.goto(`${BASE}/inbox/route`);
  await g.getByTestId('route-days').getByRole('link').first().click();
  await wait(g.getByTestId('route-counts'));
  const before = await g.getByTestId('route-earned').innerText();
  let attempt = '';
  for (const link of await g.getByTestId('route-order').getByRole('link').all()) {
    if (/22 Nightingale/.test(await link.innerText())) { await link.click(); attempt = await g.getByTestId('stop-attempts').innerText().catch(() => ''); await g.goBack(); break; }
  }
  if (!attempt && /22 Nightingale/.test(await g.getByTestId('next-stop').innerText().catch(() => ''))) attempt = await g.getByTestId('tried-before').innerText().catch(() => '');
  await g.getByTestId('next-stop').getByRole('button', { name: 'Done ✓' }).click();
  await wait(g.getByRole('status'));
  const after = await g.getByTestId('route-earned').innerText();
  const pounds = (t) => Number(t.replace(/[£,]/g, ''));
  check('CW2', 'A contract list: Done adds that visit\'s rate to the day\'s earnings, and an address with no access last week says "2nd attempt"',
    pounds(after) > pounds(before) && /2nd attempt/.test(attempt), JSON.stringify({ before, after, attempt }));

  // CW3: log this week's payment from the contract page.
  await g.goto(`${BASE}/inbox/contracts`);
  await g.getByTestId('contracts').getByRole('link', { name: /Meridian Heating/ }).click();
  const form = g.getByTestId('pay-form');
  await g.getByTestId('pay-open').click();
  await form.locator('input[name=amount]').fill('19.20');
  await form.getByRole('button', { name: 'Log it' }).click();
  check('CW3', 'Log a payment → "Payment logged ✓" and it shows against its week', await wait(g.getByText('Payment logged ✓')) && (await g.getByText(/Received £19\.20/).count()) > 0);
};
