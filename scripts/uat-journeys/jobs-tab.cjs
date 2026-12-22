// Jobs tab: lists every booked job by day (this week, then "After this week"), cancelled jobs vanish, empty state is friendly, and jobs can be booked weeks ahead.
// Uses Dave Hart (07700 900813), the big-job enquiry from the reader journey; book-it.cjs leaves him unbooked.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Diary', exact: true }).click();
  await g.getByText(/^(Everything booked, soonest first|Today first, then the week|Today, then the next two weeks)$/).waitFor({ timeout: 10000 }); // N3: Today first
  // The demo comes with this month's round visits booked (seed-rounds.ts), so the Jobs tab is never empty.
  const hasJobs = await g.getByTestId('jobs-list').count();
  check('JB1', 'Jobs tab: the demo opens with booked round visits listed', hasJobs >= 1);

  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hart' }).first().locator('a').first().click();
  await g.getByRole('link', { name: 'Book it' }).click();
  // Tomorrow, so the test doesn't fail after 8pm when today's evening slot has gone.
  await g.locator('input[name=date]').nth(1).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByText('Evening 5–8').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  const enquiryUrl = g.url().split('?')[0]; // just booked: ?booked=1 shows the way back to the diary

  // Tomorrow's card on the Diary (a busy day shows its first few and "+ N more"), then the day itself.
  await g.goto(`${BASE}/inbox/jobs`);
  const card = g.getByTestId('diary-day').filter({ hasText: 'Tomorrow' }).first();
  await card.waitFor({ timeout: 10000 });
  const cardText = await card.innerText();
  await card.getByTestId('day-map-link').click();
  const list = g.getByTestId('round-stops');
  await list.waitFor({ timeout: 10000 });
  const txt = await list.innerText();
  check('JB2', 'Diary: a job booked for tomorrow is on Tomorrow\'s card (or its "+ more") and on that day with its slot and name', (/Hart/.test(cardText) || /\+ \d+ more/.test(cardText)) && /Hart/.test(txt) && /5pm|Evening/i.test(txt), txt.slice(0, 120));

  await list.getByRole('link', { name: /Hart/ }).first().click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  check('JB3', 'Jobs tab: tapping a job opens the enquiry', g.url() === enquiryUrl, g.url());

  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
  await g.goto(`${BASE}/inbox/jobs`);
  const after = (await g.getByTestId('jobs-list').allInnerTexts()).join(' ');
  check('JB4', 'Jobs tab: a cancelled job disappears', !/Hart/.test(after));

  // Booking well ahead: pick a later date (about six weeks out) and it shows after this week.
  const ahead = new Date(Date.now() + 42 * 86400000).toISOString().slice(0, 10);
  await g.goto(enquiryUrl);
  await g.getByRole('link', { name: 'Book it' }).click();
  await g.locator('input[name=laterDate]').fill(ahead);
  await g.getByText('Morning 8–12').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  const booked = await g.getByTestId('booking-box').innerText();
  // N4: the Diary covers two weeks; a job further out is on its own day page (and Find a date).
  await g.goto(`${BASE}/inbox/jobs/day/${ahead}`);
  const later = await g.locator('main').innerText().catch(() => '');
  check('JB5', 'Book ahead: a job six weeks out can be booked and shows on that day\'s page', /Booked(:| for) .*morning/.test(booked) && /Hart/.test(later), later.slice(0, 80));
  await g.goto(enquiryUrl);
  await g.getByRole('button', { name: 'Cancel', exact: true }).click();
  await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 });
};
