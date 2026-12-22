// Landlord gas safety record: fill in one appliance, installation checks, sign, send, open the PDF, correct it.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  // The business details go at the top of every record (journeys run in file-name order, so save them here).
  await g.goto(`${BASE}/inbox/settings/business/your-business`);
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(g.getByText('Saved ✓'));
  // "Who's it for?" – a new landlord and their first property, saved as a customer in the same step.
  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByRole('link', { name: 'New gas safety record' }).click();
  await g.getByRole('link', { name: 'New landlord' }).click();
  await g.getByLabel('First name').fill('Lena');
  await g.getByLabel('Surname (optional)').fill('Landlord');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900321');
  await g.locator('[name=bill_line1]').fill('1 High Street');
  await g.locator('[name=bill_town]').fill('London');
  await g.locator('[name=bill_postcode]').fill('SE12 0AA');
  await g.locator('[name=prop_line1]').fill('4 Elm Road');
  await g.locator('[name=prop_line2]').fill('Flat A');
  await g.locator('[name=prop_postcode]').fill('SE12 9XX');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Landlord gas safety record' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z1');
  await g.getByLabel('Flue type', { exact: true }).fill('Room sealed');
  // GR1: gas rate – reading before, time it, reading after → kW gross and net, and Use puts it in Heat input.
  await g.getByTestId('gas-rate-open').locator('summary').click();
  await g.getByTestId('gr-before').fill('1234.500');
  await g.getByRole('button', { name: 'Until I stop' }).click();
  await g.getByTestId('gr-start').click();
  await g.waitForTimeout(12000);
  await g.getByTestId('gr-stop').click();
  await g.getByTestId('gr-after').fill('1234.508');
  const grText = await g.getByTestId('gr-result').innerText().catch(() => '');
  await g.getByTestId('gr-use-gross').click();
  const grKw = await g.locator('input[name=heatInputKw]').inputValue();
  check('GR1', 'Gas rate: before reading, timer, after reading → m³/h and kW gross/net; Use puts the gross kW in Heat input',
    /m³\/h/.test(grText) && /kW gross · [\d.]+ kW net/.test(grText) && grKw !== '' && grText.includes(`${grKw} kW gross`), JSON.stringify({ grText: grText.slice(0, 120), grKw }));
  await g.locator('input[name=heatInputKw]').fill('');
  await g.getByLabel('Pressure (mbar)').fill('20');
  for (const [q, a] of [['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'No'], ['Safe to use?', 'Yes']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByRole('button', { name: 'Save appliance' }).click();
  const listed = await wait(g.getByTestId('appliances-list').getByText(/Kitchen/));
  const blocked = await wait(g.getByTestId('problems'));
  check('GS1', 'Gas safety record: one appliance added, and it can’t be sent while unfinished', listed && blocked);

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
  const ready = await wait(g.getByRole('link', { name: 'Looks good – send it' }));
  check('GS2', 'Gas safety record: finished and signed, next check due shown', ready && await g.getByText(/Next check due by/).isVisible());

  await g.getByRole('link', { name: 'Looks good – send it' }).click();
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  const sent = await wait(g.getByText('Sent by text ✓'));
  const link = (await g.getByTestId('share-link').innerText()).trim();
  const pdf = await g.request.get(`${BASE}${new URL(link).pathname}/pdf`);
  const head = (await pdf.body()).subarray(0, 5).toString();
  check('GS3', 'Gas safety record: sent to the landlord, PDF opens from the private link', sent && pdf.ok() && head === '%PDF-', `${pdf.status()} ${head}`);

  await g.getByRole('button', { name: /Correct it/ }).click();
  const v2 = await wait(g.getByRole('link', { name: /1 · Landlord/ }));
  const needsSign = await wait(g.getByTestId('problems'));
  check('GS4', 'Gas safety record: “Correct it” makes a new draft that needs signing again', v2 && needsSign);
};
