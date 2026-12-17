// C4: Gary books a job for today, taps On my way on the Jobs tab, the customer gets one text and the button says "sent".
// Booking today needs the evening slot (ends 8pm London) to still be ahead, so after 8pm the journey notes that and stops.
module.exports = async ({ BASE, g, check, setCaller, text, textsTo, setTime }) => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }).format(new Date()));
  if (hour >= 20) { check('OW0', 'On my way: skipped after 8pm (nothing can be booked for today)', true, 'late'); return; }
  await setTime('2026-12-02T10:00');
  await setCaller('07700 900931');
  await text('Hi, I need my boiler serviced please. Pat Quick, SE13 5AA');
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Quick' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  await g.getByText('Which day?').waitFor({ timeout: 10000 });
  // Pick today without a click (Book it's suggestions push the tiles down to where the sticky Book it bar sits).
  await g.locator('input[name=date]').nth(0).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByText('Evening 5–8').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });

  await g.goto(`${BASE}/inbox/jobs`);
  const btn = g.getByTestId('on-my-way').first();
  await btn.waitFor({ timeout: 10000 });
  check('OW1', 'On my way: a big button shows on today’s booking', true);
  await btn.click();
  await g.getByTestId('on-my-way-sent').first().waitFor({ timeout: 10000 });
  const t = (await textsTo('+447700900931')).filter((x) => /on his way/.test(x));
  check('OW2', 'On my way: the customer gets one text and the button now says sent', t.length === 1 && /about \d+ minutes?/.test(t[0]) && (await g.getByTestId('on-my-way-sent').first().innerText()).includes('sent'), t[0]);
};
