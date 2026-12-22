// Gas warning notice: from an unsafe appliance on a gas safety record, and on its own. Sign, send, open the PDF.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const draw = async (testId) => {
    const pad = g.getByTestId(testId);
    await pad.waitFor({ timeout: 10000 });
    await pad.scrollIntoViewIfNeeded(); // the mouse only draws on what is on screen
    const box = await pad.boundingBox();
    await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
    await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  };
  await g.goto(`${BASE}/inbox/settings/business/your-business`);
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(g.getByText('Saved ✓'));

  // 1. From an unsafe appliance on a record.
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New landlord' }).click();
  await g.getByLabel('First name').fill('Wendy');
  await g.getByLabel('Surname (optional)').fill('Warning');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900322');
  await g.locator('[name=bill_line1]').fill('2 High Street');
  await g.locator('[name=bill_postcode]').fill('SE12 0AA');
  await g.locator('[name=prop_line1]').fill('8 Elm Road');
  await g.locator('[name=prop_postcode]').fill('SE12 9XX');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Landlord gas safety record' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Hall');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z9');
  await g.getByLabel('Flue type', { exact: true }).fill('Open flue');
  await g.getByLabel('Pressure (mbar)').fill('20');
  for (const [q, a] of [['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'No'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Fail'], ['Spillage / flue flow test', 'Fail'], ['Appliance serviced?', 'No'], ['Safe to use?', 'No']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByLabel(/Defects/).fill('Flue spilling fumes into the hall');
  await g.getByRole('button', { name: 'Save appliance' }).click();
  await g.getByRole('button', { name: /Issue a warning notice for Hall/ }).click();
  const prefilled = await wait(g.getByLabel('Appliance or pipework (e.g. Boiler, Gas fire)'));
  const hasName = (await g.getByLabel('Customer name').inputValue()) === 'Wendy Warning';
  await g.getByText('Immediately Dangerous (ID)', { exact: true }).click();
  await g.getByRole('group', { name: 'What did you do?' }).getByText('Turned off', { exact: true }).click();
  await g.getByRole('group', { name: /refuse permission/ }).getByText('No', { exact: true }).click();
  await g.getByLabel(/RIDDOR/).check();
  await draw('pad-engineer');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const toSend = await wait(g.getByRole('button', { name: 'Text it to the customer' }));
  check('WN1', 'Warning notice: started from an unsafe appliance with the details filled in, ready to send once signed', prefilled && hasName && toSend);
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  const sent = await wait(g.getByText('Sent by text ✓'));
  const link = (await g.getByTestId('share-link').innerText()).trim();
  const pdf = await g.request.get(`${BASE}${new URL(link).pathname}/pdf`);
  const head = (await pdf.body()).subarray(0, 5).toString();
  check('WN2', 'Warning notice: sent, PDF opens from the private link', sent && pdf.ok() && head === '%PDF-', `${pdf.status()} ${head}`);

  // 2. The record links to it.
  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByRole('main').getByRole('link').filter({ hasText: 'Wendy Warning' }).first().click(); // a draft: under "To finish" (opens its next step, so go to the record's own page from there)
  await g.waitForURL(/\/inbox\/certificates\/[0-9a-f-]{36}/, { timeout: 10000 });
  await g.goto(`${BASE}/inbox/certificates/${g.url().match(/certificates\/([0-9a-f-]{36})/)[1]}`);
  const linked = await wait(g.getByTestId('warning-notices').getByRole('link', { name: /WN-\d+ · ID/ }));
  check('WN3', 'Warning notice: linked from the gas safety record', linked);

  // 3. On its own: can't be sent until finished.
  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByTestId('notices').locator('summary').click(); // folded on the records page
  await g.getByRole('button', { name: 'Issue a warning notice' }).click();
  await g.getByLabel('Customer name').fill('Sam Standalone');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const missing = await wait(g.getByTestId('problems'));
  check('WN4', 'Warning notice: on its own, can’t be sent while unfinished', missing && !(await g.getByRole('button', { name: 'Text it to the customer' }).isVisible()));
};
