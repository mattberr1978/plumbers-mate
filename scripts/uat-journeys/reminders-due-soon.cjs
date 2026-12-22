// Certificate due reminders: a gas safety record due next month shows in "Due soon" on the Jobs tab, and Book in opens a job for it.
// Runs after gas-safety-record.cjs (file-name order), which saves the business details a record needs.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 11);
  const checkDate = d.toISOString().slice(0, 10); // checked 11 months ago, so due in about a month
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New landlord' }).click();
  await g.getByLabel('First name').fill('Rita');
  await g.getByLabel('Surname (optional)').fill('Renter-Owner');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900331');
  await g.locator('[name=bill_line1]').fill('2 Park Road');
  await g.locator('[name=bill_town]').fill('London');
  await g.locator('[name=bill_postcode]').fill('SE12 0BB');
  await g.locator('[name=prop_line1]').fill('9 Oak Lane');
  await g.locator('[name=prop_postcode]').fill('SE12 9ZZ');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Landlord gas safety record' }).click();
  await g.getByRole('link', { name: /1 · Landlord/ }).click();
  await g.getByLabel('Date of the check').fill(checkDate);
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Hall');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z2');
  await g.getByLabel('Flue type', { exact: true }).fill('Room sealed');
  await g.getByLabel('Pressure (mbar)').fill('20');
  for (const [q, a] of [['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'No'], ['Safe to use?', 'Yes']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByRole('button', { name: 'Save appliance' }).click();
  await g.getByTestId('appliances-list').waitFor({ timeout: 10000 });
  await g.getByRole('link', { name: /3 · Installation/ }).click();
  for (const [q, a] of [['Gas tightness test', 'Pass'], ['Emergency control valve accessible?', 'Yes'], ['Protective equipotential bonding satisfactory?', 'Yes'], ['Pipework visual check OK?', 'Yes'], ['CO alarm fitted and tested?', 'Yes'], ['Warning notice issued?', 'No']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: /4 · Sign/ }).click();
  const pad = g.getByTestId('pad-engineer');
  await pad.waitFor({ timeout: 10000 });
  const box = await pad.boundingBox();
  await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
  await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  await g.getByRole('button', { name: 'Save signatures' }).click();
  await g.getByRole('link', { name: 'Looks good – send it' }).click();
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  await wait(g.getByText('Sent by text ✓'));

  await g.goto(`${BASE}/inbox/jobs`);
  await (async () => { const s = g.getByTestId('to-sort'); if (await s.count() && (await s.getAttribute('open')) === null) await s.locator(':scope > summary').click(); })(); // AP2: folded under "Still to sort"
  const list = g.getByTestId('due-soon');
  const shown = await wait(list);
  const txt = shown ? (await list.textContent()) ?? '' : ''; // textContent: folded rows count too
  check('CR1', 'Due soon: a record due next month is on the Jobs tab with its property and due date', /Rita Renter-Owner/.test(txt) && /9 Oak Lane/.test(txt) && /Due (in|next)/.test(txt), txt.slice(0, 120));

  // The demo also has the rounds customers in Due soon, so pick Rita's row.
  const rita = () => g.getByTestId('due-soon').locator('li').filter({ hasText: 'Rita Renter-Owner' }).getByRole('button', { name: /Book in|Open/ });
  // N5: To book is folded under "Still to sort" on the Diary.
  const unfold = async () => {
    await (async () => { const s = g.getByTestId('to-sort'); if (await s.count() && (await s.getAttribute('open')) === null) await s.locator(':scope > summary').click(); })(); // AP2: one "Still to sort" row
    const fold = g.getByTestId('due-soon'); if (await fold.count() && !(await rita().isVisible())) await fold.locator(':scope > summary').click();
  };
  await unfold();
  await rita().click();
  const opened = await wait(g.getByRole('link', { name: 'Book it' }));
  const page = await g.locator('body').innerText();
  check('CR2', 'Due soon: Book in opens a job for that property, ready to Book it', opened && /Rita Renter-Owner/.test(page) && /9 Oak Lane/.test(page));

  const jobUrl = g.url();
  await g.goto(`${BASE}/inbox/jobs`);
  await unfold();
  await rita().click();
  await wait(g.getByRole('link', { name: 'Book it' }));
  check('CR3', 'Due soon: tapping Book in again opens the same job, not a second one', g.url() === jobUrl, g.url());
};
