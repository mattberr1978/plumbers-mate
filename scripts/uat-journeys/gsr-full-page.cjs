// R5: the gas safety record prints like the real thing – one landscape page in the familiar grid, with the tenant,
// job ref, visual-inspection-only, low and high readings, smoke alarm, notes and who received it.
// (File name sorts after gas-safety-record.cjs, which saves the business details it prints.)
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const answer = async (list) => { for (const [q, a] of list) await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click(); };

  await g.goto(`${BASE}/inbox/certificates`);
  await g.getByRole('button', { name: 'Start a new record' }).click();
  await g.getByRole('link', { name: /1 · Landlord/ }).click();
  await g.getByLabel('Landlord or agent name').fill('Lena Landlord');
  await g.getByLabel('Landlord or agent address').fill('1 High Street, London SE12 0AA');
  await g.getByLabel('Their mobile').fill('07700 900951');
  await g.getByLabel('Property address').fill('4 Elm Road, Flat B, SE12 9XX');
  const newFields = await wait(g.getByLabel('Occupier or tenant name'));
  await g.getByLabel('Occupier or tenant name').fill('Tom Tenant');
  await g.getByLabel('Occupier or tenant contact number').fill('07700 900952');
  await g.getByLabel('Your job ref').fill('JOB-42');
  await g.getByRole('button', { name: 'Save' }).click();

  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByLabel('Type (e.g. Boiler').fill('Boiler');
  await g.getByLabel('Make').fill('Demo Boilers');
  await g.getByLabel('Model').fill('Z9');
  await g.getByLabel('Flue type').fill('Room sealed');
  await g.getByLabel('Pressure (mbar)').fill('20');
  await g.getByText('Combustion readings (optional)').click();
  await g.getByLabel('CO ppm').fill('8');
  await g.getByLabel('CO high (ppm)').fill('14');
  await answer([['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'Yes'], ['Visual inspection only?', 'No'], ['Safe to use?', 'Yes']]);
  await g.getByRole('button', { name: 'Save appliance' }).click();
  await wait(g.getByTestId('appliances-list').getByText(/Kitchen/));

  await g.getByRole('link', { name: /3 · Installation/ }).click();
  await answer([['Gas tightness test', 'Pass'], ['Emergency control valve accessible?', 'Yes'], ['Protective equipotential bonding satisfactory?', 'Yes'], ['Pipework visual check OK?', 'Yes'], ['CO alarm fitted and tested?', 'Yes'], ['Smoke / fire alarm fitted and working?', 'Yes'], ['Warning notice issued?', 'No']]);
  await g.getByLabel('Notes (printed on the record').fill('Boiler pressure topped up.');
  await g.getByRole('button', { name: 'Save' }).click();

  await g.getByRole('link', { name: /4 · Sign/ }).click();
  const pad = g.getByTestId('pad-engineer');
  await pad.waitFor({ timeout: 10000 });
  const box = await pad.boundingBox();
  await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
  await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  await g.getByLabel('Received by').fill('Tom Tenant');
  await answer([['They are the', 'Tenant']]);
  await g.getByRole('button', { name: 'Save signatures' }).click();
  const ready = await wait(g.getByRole('link', { name: 'Looks good – send it' }));
  check('GF1', 'Full-page record: tenant, job ref, high reading, smoke alarm, notes and received-by can be filled in, and it’s ready to send', newFields && ready);

  await g.getByRole('link', { name: 'Looks good – send it' }).click();
  const id = new URL(g.url()).pathname.split('/').pop();
  const pdf = await g.request.get(`${BASE}/inbox/documents/${id}/pdf`);
  const body = (await pdf.body()).toString('latin1');
  const landscape = body.includes('MediaBox [0 0 841.89 595.28]') && !body.includes('MediaBox [0 0 595.28 841.89]');
  check('GF2', 'Full-page record: the PDF is one landscape A4 page', pdf.ok() && body.startsWith('%PDF-') && landscape && (body.match(/\/Type \/Page\b/g) || []).length === 1, `${pdf.status()}`);
};
