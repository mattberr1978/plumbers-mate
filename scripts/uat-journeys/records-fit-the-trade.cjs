// C8 – customers that fit the trade: tap-to-pick appliance lists, Inspected = No skips the checks, Copy appliance,
// text the tenant a copy, Turn into invoice, edit details, phone numbers as 07700 900341 and tap-to-call.
// Runs after gas-safety-record.cjs (file-name order), which saves the business details a record needs.
module.exports = async ({ BASE, g, check, textsTo }) => {
  // UX5: on a customer's page, properties and invoices are folded rows; open one (if it isn't already) before using it.
  const openFold = (id) => g.getByTestId(id).locator('summary').waitFor({ timeout: 10000 }).then(async () => { if (!(await g.getByTestId(id).evaluate((d) => d.open))) await g.getByTestId(id).locator('summary').click(); }, () => {});
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const answer = async (list) => { for (const [q, a] of list) await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click(); };

  // A new landlord with a tenant, saved with their first property from "Who's it for?".
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New landlord' }).click();
  await g.getByLabel('First name').fill('Tara');
  await g.getByLabel('Surname (optional)').fill('Trade');
  await g.getByLabel('Mobile', { exact: true }).fill('07700900341');
  await g.locator('[name=bill_line1]').fill('5 High Street');
  await g.locator('[name=bill_postcode]').fill('SE12 0AA');
  await g.locator('[name=prop_line1]').fill('12 Birch Road');
  await g.locator('[name=prop_postcode]').fill('se13 5xx');
  await g.getByLabel('Tenant name').fill('Tim Tenant');
  await g.getByLabel('Tenant mobile').fill('07700 900342');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Landlord gas safety record' }).click();
  const prefilled = await wait(g.getByRole('link', { name: /Tara Trade · 12 Birch Road, SE13 5XX/ }));
  await g.getByRole('link', { name: /1 · Landlord/ }).click();
  const tenant = (await g.getByLabel('Tenant name').inputValue()) === 'Tim Tenant' && (await g.getByLabel('Tenant mobile').inputValue()) === '07700 900342';
  await g.getByRole('button', { name: 'Today' }).click();
  await g.getByRole('button', { name: 'Save' }).click();
  check('CF1', 'Records: “Who’s it for?” saves a new landlord and property, and the record fills in with the tenant', prefilled && tenant);

  // Appliance 1: picked from the lists, all checks.
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByRole('button', { name: 'Combi boiler' }).click();
  await g.getByRole('button', { name: 'Vaillant' }).click();
  await g.getByLabel('Model', { exact: true }).fill('ecoTEC');
  await g.getByRole('button', { name: 'Room sealed fan flue' }).click();
  const picked = (await g.getByLabel('Make', { exact: true }).inputValue()) === 'Vaillant';
  await g.getByLabel('Pressure (mbar)').fill('20');
  await answer([['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'No'], ['Safe to use?', 'Yes']]);
  await g.getByRole('button', { name: 'Save appliance' }).click();
  // Copy it, then mark the copy not inspected: the remaining checks disappear.
  await g.getByRole('button', { name: 'Copy appliance 1' }).click();
  await g.getByLabel('Where is it?').fill('Loft');
  const copied = (await g.getByLabel('Make', { exact: true }).inputValue()) === 'Vaillant';
  await answer([['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'No']]);
  const skipped = !(await g.getByRole('group', { name: 'Safe to use?' }).isVisible());
  await g.getByRole('button', { name: 'Save appliance' }).click();
  const two = await wait(g.getByTestId('appliances-list').getByText(/Loft/));
  const loftOk = two && !(await g.getByTestId('problems').getByText(/Appliance 2/).count());
  check('CF2', 'Appliances: tap-to-pick lists, Copy appliance, and Inspected = No skips the checks', picked && copied && skipped && loftOk);

  await g.getByRole('link', { name: /3 · Installation/ }).click();
  await answer([['Gas tightness test', 'Pass'], ['Emergency control valve accessible?', 'Yes'], ['Protective equipotential bonding satisfactory?', 'Yes'], ['Pipework visual check OK?', 'Yes'], ['CO alarm fitted and tested?', 'Yes'], ['Warning notice issued?', 'No']]);
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: /4 · Sign/ }).click();
  const pad = g.getByTestId('pad-engineer');
  await pad.waitFor({ timeout: 10000 });
  const box = await pad.boundingBox();
  await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
  await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  await g.getByRole('button', { name: 'Save signatures' }).click();
  await g.getByRole('link', { name: 'Looks good – send it' }).click();
  const offered = await g.getByTestId('tenant-copy').getByRole('checkbox').isChecked().catch(() => false);
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  const both = await wait(g.getByText('Tenant’s copy sent by text ✓'));
  const toTenant = await textsTo('+447700900342');
  check('CF3', 'Records: “Text the tenant a copy too” sends the tenant the private link', offered && both && toTenant.some((t) => /gas safety record for 12 Birch Road/.test(t)), `${toTenant.length} texts`);

  await g.getByRole('link', { name: 'Turn into invoice' }).click();
  const line = await wait(g.getByText('“Landlord gas safety record” is filled in below – type the price.'));
  const invFor = await g.locator('header').innerText().catch(() => '');
  const job = await g.getByLabel('Job address').locator('option:checked').innerText().catch(() => '');
  check('CF4', 'Records: Turn into invoice opens a new invoice for the landlord, property and a certificate line', line && /Tara Trade/.test(invFor) && /12 Birch Road/.test(job), `${invFor} | ${job}`);

  // The customer page: big buttons, tenant and next record due, phone as 07700 900341 that rings when tapped.
  await g.goto(`${BASE}/inbox/customers?q=Tara`);
  await g.getByTestId('customers-list').getByText('Tara Trade').first().click();
  await g.getByRole('link', { name: 'Back to Tara Trade' }).click().catch(() => {}); // AP4: a landlord with one home opens on the home
  await openFold('fold-invoices');
  await openFold('fold-history');
  const tel = await g.getByTestId('customer-details').locator('a[href="tel:+447700900341"]').innerText().catch(() => '');
  const due = await g.getByTestId('next-due').first().innerText().catch(() => '');
  // N3: with the new layout the record starts from the property (Start gas record) and New invoice sits under Paperwork.
  // AP4: Start gas record lives on the property page, one tap from the home row.
  const hub = (await g.getByTestId('property-card').count()) > 0;
  const buttons = hub
    ? await wait(g.getByRole('link', { name: '+ New invoice' }))
    : await wait(g.getByRole('link', { name: 'New gas safety record' })) && await wait(g.getByRole('link', { name: 'New invoice' }));
  check('CF5', 'Customer page: phone 07700 900341 tap-to-call, New record / New invoice buttons, tenant and next record due', tel === '07700 900341' && /Next record due/.test(due) && buttons, `${tel} | ${due}`);

  await g.getByTestId('customer-details').getByRole('link', { name: 'Edit details' }).click();
  await g.getByLabel('Surname (optional)').fill('Tradesperson');
  await g.getByRole('button', { name: 'Save changes' }).click();
  check('CF6', 'Customer page: Edit details changes the name', await wait(g.getByRole('heading', { name: 'Tara Tradesperson' })));
};
