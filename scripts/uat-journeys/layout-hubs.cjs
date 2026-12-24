// N3: app layout part 2 – Jobs today first, the Customers hub, Paperwork start / finish / find, and the size checks.
// Adds its own landlord, Lyle Layout (07700 900993), with one property at 7 Pipe Lane.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);

  // LY4 – Jobs: Today comes first; the date chips are behind Find a date; pencilled-in visits are listed apart.
  await g.goto(`${BASE}/inbox/jobs`);
  const today = await wait(g.getByTestId('jobs-today'));
  const todayTop = today ? (await g.getByTestId('jobs-today').boundingBox()).y : Infinity;
  const findTop = (await g.getByTestId('find-a-date').boundingBox().catch(() => null))?.y ?? -1;
  const chipsHidden = !(await g.getByRole('group', { name: 'Pick dates' }).isVisible().catch(() => false));
  const pencilledApart = (await g.getByTestId('jobs-list').getByTestId('pencilled-job').count()) === 0;
  await g.getByTestId('find-a-date').locator(':scope > summary').click();
  const chipsShown = await wait(g.getByRole('group', { name: 'Pick dates' }));
  await g.getByRole('group', { name: 'Pick dates' }).getByRole('link', { name: 'Tomorrow' }).click();
  const picked = await g.waitForURL(/range=tomorrow/, { timeout: 10000 }).then(() => true, () => false)
    && (await g.getByTestId('find-a-date').getAttribute('open')) !== null;
  await g.getByRole('link', { name: '‹ Back to today' }).click();
  const back = await wait(g.getByTestId('jobs-today'));
  check('LY4', 'Jobs: Today is first; the date chips are behind Find a date; pencilled-in visits are listed apart; Back to today returns',
    today && findTop > todayTop && chipsHidden && pencilledApart && chipsShown && picked && back,
    JSON.stringify({ today, todayTop, findTop, chipsHidden, pencilledApart, chipsShown, picked, back }));

  // LY5 – Customers: open a landlord → their property → Start gas record lands on the record with the landlord and address filled.
  await g.goto(`${BASE}/inbox/customers/new`);
  await g.getByRole('link', { name: /^Landlord/ }).click();
  await g.getByLabel('First name').fill('Lyle');
  await g.getByLabel('Surname (optional)').fill('Layout');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900993');
  await g.locator('[name=bill_line1]').fill('1 Tab Street').catch(() => {});
  await g.locator('[name=bill_postcode]').fill('SE12 8AA');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('link', { name: 'Add their first property' }).click();
  await g.locator('[name=prop_line1]').fill('7 Pipe Lane');
  await g.locator('[name=prop_postcode]').fill('SE13 5AA');
  await g.getByRole('button', { name: 'Save property' }).click();
  await wait(g.getByText('7 Pipe Lane'));
  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Paperwork' }).click();
  await g.getByTestId('pw-customers').getByRole('link').click(); // todayHome: customers are a row on Paperwork
  const tab = await wait(g.getByRole('heading', { level: 1, name: 'Customers', exact: true }));
  if (await g.getByTestId('customers-landlords').getByTestId('customers-show-all').count()) await g.getByTestId('customers-landlords').getByTestId('customers-show-all').click();
  const inLandlords = await wait(g.getByTestId('customers-landlords').getByText('Lyle Layout'));
  const groupIds = await g.getByTestId('customers-list').locator('section').evaluateAll((ss) => ss.map((s) => s.dataset.testid)); // AP4: Recent first, then Landlords and agents
  const landlordFirst = groupIds.find((t) => t !== 'customers-recent');
  if (!inLandlords) await g.goto(`${BASE}/inbox/customers?q=Lyle`);
  await g.getByTestId('customers-list').getByText('Lyle Layout').first().click();
  // AP4: a landlord with one home opens on that home; the customer is one tap back.
  await wait(g.getByTestId('start-gas-record'));
  await g.getByRole('link', { name: 'Back to Lyle Layout' }).click();
  await wait(g.getByTestId('property-card'));
  const actions = (await g.getByTestId('customer-actions').locator('a').allInnerTexts().catch(() => [])).map((t) => t.trim());
  await g.getByTestId('property-card').filter({ hasText: '7 Pipe Lane' }).click();
  await g.getByTestId('start-gas-record').click();
  await g.waitForURL(/\/inbox\/certificates\/[0-9a-f-]{36}$/, { timeout: 10000 }).catch(() => {});
  const step1 = await g.locator('a', { hasText: '1 · Landlord, property and date' }).innerText().catch(() => '');
  check('LY5', 'Paperwork → Customers: landlords grouped first; open a landlord, Call / Text / Directions on top; Start gas record on their property opens the record with the landlord and address filled',
    tab && inLandlords && landlordFirst === 'customers-landlords' && actions[0] === 'Call' && /Lyle Layout/.test(step1) && /7 Pipe Lane/.test(step1),
    JSON.stringify({ tab, inLandlords, landlordFirst, actions, step1 }));

  // LY6 – Paperwork (AP5): the hub is three rows; that draft record is under "To finish" on the records list with its missing step, and tapping it opens that step.
  await g.goto(`${BASE}/inbox/paperwork`);
  const hubRows = (await g.getByTestId('pw-find').locator('a').allInnerTexts().catch(() => [])).map((t) => t.split('\n')[0].trim());
  await g.getByTestId('pw-records').click();
  await g.waitForURL(/\/inbox\/certificates$/, { timeout: 10000 }).catch(() => {});
  const draft = g.getByTestId('drafts-list').locator('a', { hasText: 'Lyle Layout' }).first();
  const listed = await wait(draft);
  const missing = listed ? await draft.innerText() : '';
  if (listed) await draft.click();
  const opened = listed && await g.waitForURL(/\/inbox\/certificates\/[0-9a-f-]{36}\/appliance\/new/, { timeout: 10000 }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/paperwork`);
  const sections = await g.locator('main h2').allInnerTexts();
  const noPeople = !sections.some((t) => /People and places|Tools/i.test(t));
  check('LY6', 'Paperwork: three rows (records, invoices, documents) then Recent; a draft record under To finish says what’s missing (Add an appliance) and opens that step; no People or Tools section',
    hubRows.slice(0, 3).join(',').startsWith('Gas safety records,Invoices,Documents') && /Add an appliance/.test(missing) && opened && noPeople,
    JSON.stringify({ hubRows, missing, opened, sections }));

  // LY7 – at 375px each tab fits the screen width and is under 1,200px tall (long lists stop at Show all); old links still open.
  await g.setViewportSize({ width: 375, height: 812 });
  const sizes = {};
  for (const [name, path] of [['Inbox', '/inbox'], ['Jobs', '/inbox/jobs'], ['Customers', '/inbox/customers'], ['Paperwork', '/inbox/paperwork'], ['More', '/inbox/more']]) {
    await g.goto(`${BASE}${path}`);
    await g.locator('main').waitFor({ timeout: 10000 });
    // Long lists (enquiries, jobs, customers, unfinished paperwork) don't count; everything around them must fit, and the
    // capped lists must stop at Show all.
    sizes[name] = await g.evaluate(() => {
      const lists = [...document.querySelectorAll('main ul, main [data-long-list]')].filter((el) => !el.parentElement.closest('main ul, main [data-long-list]'));
      const listH = lists.reduce((n, el) => n + el.getBoundingClientRect().height, 0);
      return { w: document.documentElement.scrollWidth, h: Math.round(document.documentElement.scrollHeight - listH), full: document.documentElement.scrollHeight };
    });
  }
  await g.goto(`${BASE}/inbox/customers`);
  const capped = await g.getByTestId('customers-list').locator('section[data-testid^=customers-]').evaluateAll((ss) => ss.every((s) => s.querySelectorAll('a[href^="/inbox/customers/"]').length <= 5 || s.dataset.testid === 'customers-everyone'));
  sizes.customersCapped = capped;
  const fits = Object.entries(sizes).every(([k, s]) => k === 'customersCapped' ? s : s.w <= 375 && s.h < 1200);
  const old = {};
  for (const [path, title] of [['/inbox/more', 'More'], ['/inbox/paperwork', 'Paperwork'], ['/inbox/documents', 'Everything you’ve sent'], ['/inbox/customers', 'Customers']]) {
    await g.goto(`${BASE}${path}`);
    old[path] = await wait(g.getByRole('heading', { level: 1, name: title, exact: true }));
  }
  await g.setViewportSize({ width: 390, height: 844 });
  check('LY7', 'At 375px Inbox, Jobs, Customers, Paperwork and More fit the screen width and, apart from their long lists (which stop at Show all), are under 1,200px tall; old links open the right pages',
    fits && Object.values(old).every(Boolean), JSON.stringify({ sizes, old }));
};
