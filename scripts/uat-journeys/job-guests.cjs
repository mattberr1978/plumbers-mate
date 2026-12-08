// L1: Gary adds a builder to a job; the builder opens the private link, posts an update with a photo and marks
// their part done; Gary sees it and posts back; removing the builder kills the link.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
module.exports = async ({ BASE, g, check, textsTo }) => {
  // A customer gets in touch through the website.
  const site = await g.context().newPage();
  await site.goto(`${BASE}/site/gary-gas`);
  await site.locator('input[name=name]').fill('Gwen Guestjob');
  await site.locator('input[name=phone]').fill('07700 900962');
  await site.locator('input[name=postcode]').fill('SE12 8AA');
  await site.locator('select[name=jobType]').selectOption('no_heat');
  await site.getByRole('button', { name: /^Send to/ }).click();
  await site.getByRole('status').waitFor({ timeout: 15000 });
  await site.close();

  // JG1: Gary adds Bob the builder.
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Guestjob' }).first().locator('a').first().click();
  await g.getByTestId('action-dock').waitFor({ timeout: 10000 });
  if (await g.getByTestId('people-row').count()) await g.getByTestId('people-row').click(); // N2: trades are on People on this job
  const card = g.getByTestId('trades-card');
  await card.waitFor({ timeout: 10000 });
  await card.getByText('Add a trade').click();
  await card.locator('input[name=name]').fill('Bob Builder');
  await card.locator('input[name=phone]').fill('07700 900961');
  await card.locator('textarea[name=note]').fill('Make good the flue hole');
  await card.getByRole('button', { name: 'Add and text them the link' }).click();
  await g.getByTestId('trade-row').first().waitFor({ timeout: 10000 });
  const status1 = await g.getByTestId('trade-status').first().innerText();
  const invite = (await textsTo('+447700900961')).find((x) => x.includes('has added you to a job at')) || '';
  const link = (invite.match(/\/g\/[\w-]+/) || [])[0];
  check('JG1', 'Trades on a job: Gary adds a builder, the card says Invited and they get a text with a link', status1 === 'Invited' && !!link, `${status1} | ${invite.slice(0, 160)}`);
  if (!link) return;

  // JG2: the builder opens the link: sees the note, never the customer's number.
  const guest = await g.context().browser().newPage();
  await guest.goto(`${BASE}${link}`);
  const html = await guest.content();
  check('JG2', 'Trades on a job: the link shows Gary’s note and not the customer’s number', html.includes('Make good the flue hole') && !html.includes('900962') && !html.includes('Guestjob'));

  // JG3: the builder posts an update with a photo and marks their part done.
  await guest.locator('textarea[name=text]').fill('Done, filled and painted');
  await guest.locator('input[name=photos]').first().setInputFiles({ name: 'wall.png', mimeType: 'image/png', buffer: PNG });
  await guest.getByRole('button', { name: 'Mark my part done' }).click();
  await guest.getByText(/knows your part is done/).waitFor({ timeout: 15000 }).catch(() => {});
  await g.reload();
  const cardText = await g.getByTestId('trades-card').innerText();
  const told = (await textsTo('+447700900200')).some((x) => x.includes('Bob Builder (Builder) says their part is done'));
  const photo = await g.getByTestId('job-updates').locator('img').count();
  check('JG3', 'Trades on a job: the builder’s update, photo and Done ✓ show on Gary’s job, and Gary gets a text', cardText.includes('Done, filled and painted') && cardText.includes('Done ✓') && photo === 1 && told, cardText.slice(0, 200));

  // JG3b: Gary posts back; the builder sees it.
  await g.getByTestId('trades-card').locator('textarea[name=text]').fill('Gas capped, safe to work');
  await g.getByRole('button', { name: 'Send to the trades' }).click();
  await g.getByText('Sent to the trades.').waitFor({ timeout: 10000 }).catch(() => {});
  await guest.reload();
  check('JG3b', 'Trades on a job: Gary’s update shows on the builder’s page', (await guest.getByTestId('guest-updates').innerText()).includes('Gas capped, safe to work'));

  // JG4: Gary removes the builder: the link stops working.
  await g.getByTestId('trade-row').first().getByRole('button', { name: 'Remove' }).click();
  await g.getByText('Removed – their link no longer works.').waitFor({ timeout: 10000 }).catch(() => {});
  await guest.reload();
  const gone = await guest.locator('main').innerText();
  check('JG4', 'Trades on a job: after Remove, the link says it has expired', /This link has expired/i.test(gone) && !gone.includes('Make good the flue hole'));
  await guest.close();
};
