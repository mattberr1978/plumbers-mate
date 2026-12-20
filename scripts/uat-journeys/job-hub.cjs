// L4: tasks on a job and read-only progress links.
// JH1 Gary adds "Cap gas" (himself) and "Make good flue hole" (Bob Builder) – Bob's page shows only his task.
// JH2 Bob ticks it – Gary's card shows it done, the progress page gains "Builder done".
// JH3 an estate agent's page: progress, no £, no invoice number, no customer name or number.
// JH4 the landlord who is paying (the customer) sees the invoice total.
module.exports = async ({ BASE, g, check, textsTo }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const site = await g.context().newPage();
  await site.goto(`${BASE}/site/gary-gas`);
  await site.locator('input[name=name]').fill('Jo Hubjob');
  await site.locator('input[name=phone]').fill('07700 900972');
  await site.locator('input[name=postcode]').fill('SE12 8AA');
  await site.locator('select[name=jobType]').selectOption('no_heat');
  await site.getByRole('button', { name: /^Send to/ }).click();
  await site.getByRole('status').waitFor({ timeout: 15000 });
  await site.close();

  const openJob = async () => {
    await g.goto(`${BASE}/inbox?all=1`);
    await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Hubjob' }).first().locator('a').first().click();
    await g.getByTestId('action-dock').waitFor({ timeout: 10000 });
    if (await g.getByTestId('people-row').count()) await g.getByTestId('people-row').click(); // N2: trades, tasks and viewers are on People on this job
    await g.getByTestId('hub-card').waitFor({ timeout: 10000 });
  };
  await openJob();
  const jobUrl = g.url().split('#')[0].split('?')[0];

  // Bob the builder on the job.
  const trades = g.getByTestId('trades-card');
  await trades.getByText('Add a trade').click();
  await trades.locator('input[name=name]').fill('Bob Builder');
  await trades.locator('input[name=phone]').fill('07700 900973');
  await trades.getByRole('button', { name: 'Add and text them the link' }).click();
  await g.getByTestId('trade-row').first().waitFor({ timeout: 10000 });
  const invite = (await textsTo('+447700900973')).find((x) => x.includes('has added you to a job at')) || '';
  const gLink = (invite.match(/\/g\/[\w-]+/) || [])[0];

  // JH1
  const hub = g.getByTestId('hub-card');
  await hub.locator('input[name=title]').fill('Cap gas');
  await hub.getByRole('button', { name: 'Add task' }).click();
  await g.getByTestId('task-row').first().waitFor({ timeout: 10000 });
  await g.getByTestId('hub-card').locator('input[name=title]').fill('Make good flue hole');
  await g.getByTestId('hub-card').locator('select[name=who]').selectOption({ label: 'Bob Builder (Builder)' });
  await g.getByTestId('hub-card').getByRole('button', { name: 'Add task' }).click();
  await g.getByTestId('task-row').nth(1).waitFor({ timeout: 10000 });
  const bob = await g.context().browser().newPage();
  await bob.goto(`${BASE}${gLink}`);
  const bobTasks = await bob.getByTestId('guest-tasks').innerText();
  check('JH1', 'Job hub: Gary adds tasks for himself and Bob; Bob’s page shows only his own', bobTasks.includes('Make good flue hole') && !bobTasks.includes('Cap gas'), bobTasks);

  // JH2
  await bob.getByRole('button', { name: 'Tick it off' }).click();
  await bob.getByText('Done ✓ (undo)').waitFor({ timeout: 10000 }).catch(() => {});
  await g.goto(jobUrl);
  const rows = await g.getByTestId('task-row').allInnerTexts();
  const doneOnCard = rows.some((r) => r.includes('Make good flue hole') && r.includes('Done ✓'));

  // JH3: estate agent
  await g.getByTestId('viewers-section').getByText('Share progress with someone').click();
  const viewers = g.getByTestId('viewers-section');
  await viewers.getByText('Estate agent', { exact: true }).click();
  await viewers.locator('input[name=name]').fill('Es Tate');
  await viewers.locator('input[name=phone]').fill('07700 900974');
  await viewers.getByRole('button', { name: 'Share and text them the link' }).click();
  await wait(g.getByTestId('viewer-row'));
  const sText = (await textsTo('+447700900974')).find((x) => x.includes('has shared the progress of the job at')) || '';
  const sLink = (sText.match(/\/s\/[\w-]+/) || [])[0];
  const est = await g.context().browser().newPage();
  await est.goto(`${BASE}${sLink}`);
  const estHtml = await est.content();
  const estText = await est.locator('main').innerText();
  check('JH2', 'Job hub: Bob ticks his task – it shows done on Gary’s card and “Builder done” on the progress page', doneOnCard && estText.includes('Builder done'), `${rows.join(' | ')} || ${estText.slice(0, 200)}`);
  check('JH3', 'Job hub: an estate agent’s page shows progress and no prices, invoice numbers, customer name or number',
    estText.includes('Job received') && !/£|INV-|Hubjob|900972|Cap gas|flue hole/.test(estHtml), estText.slice(0, 200));

  // JH4: the customer is the landlord and pays: save as customer, make and send an invoice.
  await g.goto(`${BASE}/inbox/settings/business/your-business`);
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(g.getByText('Saved ✓'));
  await openJob();
  await g.goto(jobUrl.replace(/\/people$/, ''));
  await g.getByTestId('action-dock').waitFor({ timeout: 10000 });
  if (await g.getByTestId('more-options').count()) await g.getByTestId('more-options').locator('summary').click(); // N2: in More options
  await g.getByRole('link', { name: 'Save as customer' }).click();
  await g.getByRole('link', { name: /^Landlord/ }).click();
  await g.getByRole('button', { name: 'Save customer' }).click();
  await openFold('fold-invoices');
  await g.getByRole('link', { name: 'New invoice' }).click();
  const lines = g.getByTestId('invoice-lines');
  await lines.getByLabel('How many').nth(1).fill('1');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  await wait(g.getByText('Sent by text ✓'));
  await g.goto(jobUrl);
  await g.getByTestId('viewers-section').getByText('Share progress with someone').click();
  const v2 = g.getByTestId('viewers-section');
  await v2.getByText('Landlord', { exact: true }).click();
  await v2.locator('input[name=name]').fill('Lan Lord');
  await v2.locator('input[name=phone]').fill('07700 900972');
  await v2.getByRole('button', { name: 'Share and text them the link' }).click();
  await g.getByTestId('viewer-row').nth(1).waitFor({ timeout: 10000 });
  const lText = (await textsTo('+447700900972')).find((x) => x.includes('has shared the progress of the job at')) || '';
  const lLink = (lText.match(/\/s\/[\w-]+/) || [])[0];
  await est.goto(`${BASE}${lLink}`);
  const landlord = await est.locator('main').innerText();
  check('JH4', 'Job hub: the landlord who is paying sees the invoice total', /£\d/.test(landlord) && /INV-/.test(landlord), landlord.slice(0, 300));
  await est.close();
  await bob.close();
};
