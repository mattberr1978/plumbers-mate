// N2: the app laid out around Gary's day – five tabs, the Inbox grouped by what to do first, the job page as a flow.
// Uses its own callers 07700 900991 (a gas smell in the garage) and 07700 900992 (Lily Flow, a dripping tap).
module.exports = async ({ BASE, g, check, setCaller, text }) => {
  const nav = () => g.getByRole('navigation', { name: 'Main' });

  // LY1 – bar, header and More
  await g.goto(`${BASE}/inbox`);
  const tabs = (await nav().getByRole('link').allInnerTexts()).map((t) => t.replace(/\d+/g, '').trim());
  const headerLogOut = await g.locator('header').getByRole('button', { name: 'Log out' }).count();
  await nav().getByRole('link', { name: 'More' }).click();
  const more = await g.getByRole('heading', { level: 1, name: 'More', exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  const lastButton = (await g.locator('main button').allInnerTexts()).map((t) => t.trim()).filter(Boolean).pop();
  check('LY1', 'Bottom bar reads Inbox, Diary, Customers, Paperwork, More; no Log out in the Inbox header; More has Log out last',
    tabs.join(',') === 'Inbox,Diary,Customers,Paperwork,More' && headerLogOut === 0 && more && lastButton === 'Log out', `${tabs.join(',')} | header log out: ${headerLogOut} | last: ${lastButton}`);

  // LY2 – grouped Inbox: groups in order, a gas smell under Urgent, Show all expands To call back
  await setCaller('07700 900991'); await text('Gus Leak here, I can smell gas in my garage, SE6 2AA');
  await setCaller('07700 900992'); await text('Hi it’s Lily Flow, my kitchen tap is dripping, 4 Lee Road SE12 8AA');
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').waitFor({ timeout: 10000 });
  const order = await g.getByTestId('inbox-list').locator('section').evaluateAll((ss) => ss.map((s) => s.getAttribute('data-testid')));
  const want = ['group-urgent', 'group-big', 'group-callBack', 'group-waiting'];
  const inOrder = order.every((k, i) => want.includes(k) && (i === 0 || want.indexOf(order[i - 1]) < want.indexOf(k)));
  const gasUrgent = (await g.getByTestId('group-urgent').locator('li', { hasText: /garage/i }).count()) === 1;
  const callBack = g.getByTestId('group-callBack');
  const title = await callBack.locator('h2').innerText();
  const total = Number((title.match(/(\d+)\s*$/) || [])[1] || 0);
  const before = await callBack.locator('li').count();
  let expands = total <= 5 ? before === total : false;
  if (total > 5) {
    await g.getByTestId('show-all').click();
    await g.waitForURL(/all=1/, { timeout: 10000 }).catch(() => {});
    expands = before === 5 && (await g.getByTestId('group-callBack').locator('li').count()) === total;
  }
  check('LY2', 'Inbox grouped Urgent → Big jobs → To call back → Waiting; the gas smell is under Urgent; Show all lists the rest', inOrder && gasUrgent && expands, `${order.join(',')} | gas urgent: ${gasUrgent} | ${before} of ${total}`);

  // LY3 – the job page as a flow
  // Gas smell: only the banner, Call now and Not for me until "Made safe – carry on".
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('group-urgent').locator('li', { hasText: /garage/i }).first().locator('a').click();
  await g.getByTestId('gas-banner').waitFor({ timeout: 10000 });
  const dockLocked = (await g.getByTestId('action-dock').locator('button, a').allInnerTexts()).map((t) => t.trim());
  const lockedHidden = (await g.getByRole('link', { name: 'Book it' }).count()) === 0 && (await g.getByTestId('more-options').count()) === 0 && (await g.getByTestId('people-row').count()) === 0;
  await g.getByTestId('made-safe').click();
  const bookAfterSafe = await g.getByRole('link', { name: 'Book it' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  const gasOk = dockLocked.join(',') === 'Call now,Not for me' && lockedHidden && bookAfterSafe;

  // A new enquiry: Call back, then Book it (big, no Done – that's for booked jobs); after Book it the progress line moves to Booked and shows Directions.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li', { hasText: 'Lily Flow' }).first().locator('a').click();
  await g.getByTestId('job-flow').waitFor({ timeout: 10000 });
  const jobUrl = g.url();
  const newStage = await g.getByTestId('job-flow').getAttribute('data-stage');
  const callFirst = (await g.getByTestId('action-dock').getByRole('button', { name: /^Call / }).count()) === 1 && (await g.getByTestId('next-step').count()) === 0 && (await g.getByTestId('book-it').count()) === 1;
  const secondary = (await g.getByTestId('secondary').locator('a, button').allInnerTexts()).map((t) => t.trim());
  await g.getByTestId('book-it').click();
  await g.getByText('Which day?').waitFor({ timeout: 10000 });
  await g.locator('input[name=date]').nth(1).evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await g.getByText('Morning 8–12').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  await g.getByTestId('booking-box').waitFor({ timeout: 10000 });
  const bookedStage = await g.getByTestId('job-flow').getAttribute('data-stage');
  const current = await g.getByTestId('progress').locator('[aria-current="step"]').innerText().catch(() => '');
  const directions = await g.getByTestId('next-step').innerText().catch(() => '');
  check('LY3', 'Job page: a new enquiry has Call back then Book it (Later · Not for me below, no Done); after booking the progress line is at Booked with Directions; a gas smell shows only Call now and Not for me until Made safe',
    gasOk && newStage === 'new' && callFirst && secondary.join(',') === 'Later,Not for me' && bookedStage === 'booked' && /Booked/.test(current) && directions.trim() === 'Directions',
    JSON.stringify({ dockLocked, lockedHidden, bookAfterSafe, newStage, callFirst, secondary, bookedStage, current, directions }));

  // People on this job opens its own page, and back returns to the job.
  await g.getByTestId('people-row').click();
  const people = await g.getByRole('heading', { level: 1, name: 'People on this job' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.getByRole('link', { name: /^Back to / }).click();
  const backToJob = await g.waitForURL(jobUrl, { timeout: 10000 }).then(() => true, () => false) && (await g.getByTestId('job-flow').count()) === 1;
  check('LP1', 'Job page: People on this job opens its own page and back returns to the job', people && backToJob, g.url());
};
