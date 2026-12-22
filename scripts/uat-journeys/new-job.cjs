// J2 Add a job yourself: work that came in outside the app.
// Regular customer in under 30 seconds (name → property → Service → Tomorrow 9am → Save), and the "Not booked yet" path
// for a new customer, which lands in the inbox. Relies on Lena Landlord (07700 900321) saved by customers.cjs.
module.exports = async ({ BASE, g, check, textsTo }) => {
  const wait = (loc, timeout = 10000) => loc.waitFor({ timeout }).then(() => true, () => false);
  const chip = (name) => g.locator('label').filter({ hasText: new RegExp(`^${name}`) }).first().click();

  // 1. Regular customer, booked for tomorrow 9am.
  await g.goto(`${BASE}/inbox/jobs`);
  const started = Date.now();
  await g.getByTestId('new-job').click();
  await g.getByRole('heading', { name: 'New job' }).waitFor({ timeout: 10000 });
  await g.getByLabel('Search customers').fill('lena');
  const listed = await wait(g.getByTestId('pick-customer').getByText('Lena Landlord').first());
  if (listed) await g.getByTestId('pick-customer').getByText('Lena Landlord').first().click();
  await wait(g.getByTestId('picked-customer'));
  const propertyPicked = (await g.locator('input[name=where]:checked').count()) === 1;
  await chip('Boiler service');
  await chip('Tomorrow');
  await chip('At a time');
  // AP7: on a busy day the least-driving time is picked for him, so choose 9am as Gary would.
  await g.locator('select[name=time]').selectOption('09:00');
  await g.getByRole('button', { name: /^Confirm booking – .*9am/ }).click();
  const box = g.getByTestId('booking-box');
  const booked = await wait(box);
  const seconds = (Date.now() - started) / 1000;
  const bookedText = booked ? await box.innerText() : '';
  const lenaTexts = await textsTo('+447700900321');
  check('NJ1', 'New job: regular customer → property → Service → Tomorrow 9am → Save books it, in under 30 seconds, no text unless ticked',
    listed && propertyPicked && /Booked(:| for) \w{3} \d+ \w{3}, 9am/.test(bookedText) && seconds < 30 && !lenaTexts.some((t) => /you're booked for/.test(t)),
    `${bookedText.slice(0, 60)} in ${seconds.toFixed(1)}s`);

  // The diary card shows only the first 3 jobs of a busy day, so look on tomorrow's day page.
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  await g.goto(`${BASE}/inbox/jobs/day/${tomorrow}`);
  const onJobs = await wait(g.getByText('Lena Landlord').first());
  check('NJ2', 'New job: it is in the diary on tomorrow', onJobs);

  // 2. New customer, "Not booked yet", from the inbox. A clash warns but never blocks.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('new-job').click();
  await g.getByRole('heading', { name: 'New job' }).waitFor({ timeout: 10000 });
  await g.getByLabel('First name').fill('Nora');
  await g.getByLabel('Surname (optional)').fill('Newman');
  await g.getByLabel('Mobile').fill('07700 900971');
  await g.getByTestId('address-finder').first().getByRole('button', { name: 'Enter it myself' }).click(); // the address boxes are folded until asked for
  await g.locator('[name=bill_line1]').fill('7 Southbrook Road');
  await g.locator('[name=bill_postcode]').fill('SE12 8LH');
  await chip('Breakdown');
  await chip('Tomorrow');
  await chip('At a time');
  const clash = await wait(g.getByTestId('when-warnings').getByText(/Clashes with Lena Landlord/), 5000);
  check('NJ3', 'New job: picking a time that clashes shows a warning (not a block)', clash);

  await chip('Not booked yet');
  await g.getByTestId('more-details').locator('summary').click(); // how they got in touch is folded away
  await chip('WhatsApp');
  await g.getByRole('button', { name: /^Save – to sort later/ }).click();
  await wait(g.getByRole('heading', { name: 'Nora Newman' }));
  const page = await g.locator('main').innerText().catch(() => '');
  await g.goto(`${BASE}/inbox?all=1`);
  const inInbox = await wait(g.getByTestId('inbox-list').getByText('Nora Newman').first());
  const noraTexts = await textsTo('+447700900971');
  check('NJ4', 'New job: "Not booked yet" saves a new customer and puts the job in the inbox to sort later, with no text',
    inInbox && /added by you \(WhatsApp\)/.test(page) && /Customer: Nora Newman/.test(page) && noraTexts.length === 0, page.slice(0, 80));
};
