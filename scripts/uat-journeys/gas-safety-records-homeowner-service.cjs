// Homeowner gas safety record and boiler service record: fill in, sign, send, open the PDF.
// (File name sorts after gas-safety-record.cjs, which saves the business details they print.)
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const sign = async () => {
    await g.getByRole('link', { name: /· Sign/ }).click();
    const pad = g.getByTestId('pad-engineer');
    await pad.waitFor({ timeout: 10000 });
    const box = await pad.boundingBox();
    await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
    await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
    await g.getByRole('button', { name: 'Save signatures' }).click();
  };
  const answer = async (list) => { for (const [q, a] of list) await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click(); };
  const sendAndOpen = async () => {
    await g.getByRole('link', { name: 'Looks good – send it' }).click();
    await g.getByRole('button', { name: 'Text it to the customer' }).click();
    const sent = await wait(g.getByText('Sent by text ✓'));
    const link = (await g.getByTestId('share-link').innerText()).trim();
    const pdf = await g.request.get(`${BASE}${new URL(link).pathname}/pdf`);
    return sent && pdf.ok() && (await pdf.body()).subarray(0, 5).toString() === '%PDF-';
  };

  // Homeowner record: no landlord section, next check optional.
  // A new homeowner: their address is the property, so there's no separate property step.
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New customer' }).click();
  await g.getByRole('link', { name: /^Homeowner/ }).click();
  await g.getByLabel('First name').fill('Hana');
  await g.getByLabel('Surname (optional)').fill('Homeowner');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900322');
  await g.locator('[name=bill_line1]').fill('2 Oak Road');
  await g.locator('[name=bill_postcode]').fill('SE12 9YY');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Homeowner gas safety record' }).click();
  await g.getByRole('link', { name: /1 · Customer/ }).click();
  const noLandlord = (await g.getByText('Landlord or agent address').count()) === 0 && (await g.getByLabel('Homeowner name').inputValue()) === 'Hana Homeowner';
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  const noLandlordQ = (await g.getByRole('group', { name: 'Is it the landlord’s appliance?' }).count()) === 0;
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z2');
  await g.getByLabel('Flue type', { exact: true }).fill('Room sealed');
  await g.getByLabel('Pressure (mbar)').fill('20');
  await answer([['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'No'], ['Safe to use?', 'Yes']]);
  await g.getByRole('button', { name: 'Save appliance' }).click();
  await g.getByRole('link', { name: /3 · Installation/ }).click();
  await answer([['Gas tightness test', 'Pass'], ['Emergency control valve accessible?', 'Yes'], ['Protective equipotential bonding satisfactory?', 'Yes'], ['Pipework visual check OK?', 'Yes'], ['CO alarm fitted and tested?', 'Yes'], ['Warning notice issued?', 'No']]);
  await g.getByRole('button', { name: 'Save' }).click();
  await sign();
  const ready = await wait(g.getByRole('link', { name: 'Looks good – send it' }));
  const noDue = (await g.getByText(/Next check due by/).count()) === 0;
  check('HS1', 'Homeowner record: no landlord questions, finishes and signs, next check due is optional', noLandlord && noLandlordQ && ready && noDue);
  check('HS2', 'Homeowner record: sent, PDF opens from the private link', await sendAndOpen());

  // Boiler service record: one boiler, service checklist.
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New customer' }).click();
  await g.getByRole('link', { name: /^Homeowner/ }).click();
  await g.getByLabel('First name').fill('Sam');
  await g.getByLabel('Surname (optional)').fill('Customer');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900323');
  await g.locator('[name=bill_line1]').fill('9 Oak Road');
  await g.locator('[name=bill_postcode]').fill('SE12 9ZZ');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Boiler service record' }).click();
  const noInstall = (await g.getByRole('link', { name: /Installation/ }).count()) === 0;
  await g.getByRole('link', { name: 'Add the boiler' }).click();
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z3');
  await answer([['Boiler cleaned?', 'Yes'], ['Seals checked?', 'Yes'], ['Burner checked?', 'Yes'], ['Heat exchanger checked?', 'Yes'], ['Condensate pipe and trap clear?', 'Yes'], ['Safe to use?', 'Yes']]);
  await g.getByRole('button', { name: 'Save the boiler' }).click();
  const needsReading = await wait(g.getByTestId('problems').getByText(/combustion reading/));
  await g.getByRole('link', { name: /Boiler to add|Kitchen/ }).first().click();
  await g.getByText('Readings', { exact: true }).click();
  await g.getByLabel('CO ppm').fill('8');
  await g.getByRole('button', { name: 'Save the boiler' }).click();
  await sign();
  const ready2 = await wait(g.getByRole('link', { name: 'Looks good – send it' }));
  check('HS3', 'Service record: one boiler and a checklist, no installation checks, needs a reading before it can be sent', noInstall && needsReading && ready2);
  check('HS4', 'Service record: sent, PDF opens from the private link', await sendAndOpen());
};
