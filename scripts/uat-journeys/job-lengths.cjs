// G3: an install (Dave Hart, 07700 900813) is pre-selected "All day 8–5"; the customer text says "all day"; Jobs shows "All day".
module.exports = async ({ BASE, g, check, textsTo }) => {
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hart' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  await g.getByText('Which day?').waitFor({ timeout: 10000 });
  const preset = await g.locator('input[name=slot][value=allday]').isChecked();
  const note = await g.getByText(/about 4–6 hours/).count();
  check('JL1', 'Book it for an install: All day 8–5 is pre-selected and the 4–6 hours note shows', preset && note > 0);
  await g.locator('input[name=date]').nth(2).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  const box = g.getByTestId('booking-box');
  await box.waitFor({ timeout: 10000 });
  const enquiryUrl = g.url();
  const booked = await box.innerText();
  const t = await textsTo('+447700900813');
  check('JL2', 'All-day booking: "Booked: …, all day" and the customer text says all day', /Booked(:| for) .*all day/.test(booked) && t.some((x) => /you're booked for .* all day\./.test(x)), booked.slice(0, 80));
  await g.goto(`${BASE}/inbox/jobs`);
  const jobs = await g.locator('main').innerText();
  check('JL3', 'Jobs tab shows "All day"', /All day/.test(jobs));
  // Put things back for the journeys that follow.
  await g.goto(enquiryUrl);
  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
};
