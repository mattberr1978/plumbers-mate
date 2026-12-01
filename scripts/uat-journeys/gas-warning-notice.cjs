// Gas warning notice: from an unsafe appliance on a gas safety record, and on its own. Sign, send, open the PDF.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const draw = async (testId) => {
    const pad = g.getByTestId(testId);
    await pad.waitFor({ timeout: 10000 });
    const box = await pad.boundingBox();
    await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
    await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  };
  await g.goto(`${BASE}/inbox/settings/business`);
  await g.getByRole('button', { name: 'Save my details' }).click();
  await wait(g.getByText('Saved ✓'));

  // 1. From an unsafe appliance on a record.
  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByRole('button', { name: 'Start a new record' }).click();
  await g.getByRole('link', { name: /1 · Landlord/ }).click();
  await g.getByLabel('Landlord or agent name').fill('Wendy Warning');
  await g.getByLabel('Landlord or agent address').fill('2 High Street, London SE12 0AA');
  await g.getByLabel('Their mobile').fill('07700 900322');
  await g.getByLabel('Property address').fill('8 Elm Road, SE12 9XX');
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Hall');
  await g.getByLabel('Type (e.g. Boiler').fill('Boiler');
  await g.getByLabel('Make').fill('Demo Boilers');
  await g.getByLabel('Model').fill('Z9');
  await g.getByLabel('Flue type').fill('Open flue');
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
  await g.getByTestId('records-list').getByRole('link').first().click();
  const linked = await wait(g.getByTestId('warning-notices').getByRole('link', { name: /WN-\d+ · ID/ }));
  check('WN3', 'Warning notice: linked from the gas safety record', linked);

  // 3. On its own: can't be sent until finished.
  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByRole('button', { name: 'Issue a warning notice' }).click();
  await g.getByLabel('Customer name').fill('Sam Standalone');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const missing = await wait(g.getByTestId('problems'));
  check('WN4', 'Warning notice: on its own, can’t be sent while unfinished', missing && !(await g.getByRole('button', { name: 'Text it to the customer' }).isVisible()));
};
