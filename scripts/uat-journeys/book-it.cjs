// Gary books a job from an enquiry: the customer gets a text, the job leaves the inbox list,
// and Change / Cancel work. Uses the Dave Hart big-job enquiry (07700 900813) created by the reader journey.
module.exports = async ({ BASE, g, check, textsTo }) => {
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hart' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  await g.getByRole('heading', { name: /Book it/ }).waitFor({ timeout: 10000 });
  await g.getByText('Which day?').waitFor();
  // The second day (tomorrow) and the morning slot.
  await g.locator('input[name=date]').nth(1).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByText('Morning 8–12').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  const box = g.getByTestId('booking-box');
  await box.waitFor({ timeout: 10000 });
  const enquiryUrl = g.url();
  const booked = await box.innerText();
  let t = await textsTo('+447700900813');
  const confirm = t.filter((x) => /you're booked for .* morning\. Gary will text when they're on their way/.test(x));
  check('BK1', 'Book it: pick tomorrow morning → "Booked:" shown and the customer gets a confirmation text', /Booked(:| for) \w{3} \d+ \w{3}, morning/.test(booked) && confirm.length === 1, booked.slice(0, 80));

  // B5: Book it saved them as a customer too (the call gave a name and address, so "Save" was ticked).
  const saved = await g.getByTestId('saved-customer').first().innerText().catch(() => '');
  check('BK5', 'Book it saves the caller as a customer in the same step (no separate "Save as customer")', /Customer: .*Hart/.test(saved), saved);

  await g.goto(`${BASE}/inbox?all=1`);
  const inList = (await g.getByTestId('inbox-list').innerText()).includes('Hart');
  check('BK2', 'A booked enquiry leaves the inbox list', !inList);

  await g.goto(enquiryUrl);
  await g.getByRole('link', { name: 'Change' }).click();
  await g.getByText('Afternoon 12–5').click();
  await g.getByRole('button', { name: 'Save the change' }).click();
  await g.getByText(/Booked(:| for) .*afternoon/).waitFor({ timeout: 10000 });
  t = await textsTo('+447700900813');
  check('BK3', 'Change: moving to the afternoon updates the booking and texts again', t.filter((x) => /you're booked for/.test(x)).length === 2);

  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
  t = await textsTo('+447700900813');
  await g.goto(`${BASE}/inbox?all=1`);
  const back = (await g.getByTestId('inbox-list').innerText()).includes('Hart');
  check('BK4', 'Cancel: customer gets an apology and the enquiry is back in the inbox', t.some((x) => /sorry.*cancel your booking/.test(x)) && back);
};
