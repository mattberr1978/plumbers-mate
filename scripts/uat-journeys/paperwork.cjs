// Business details + documents: save details, make a sample document, text it, open the customer's private link, stop the link.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox/settings/business/your-business`);
  await g.getByRole('button', { name: 'Save', exact: true }).waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await g.getByText('Saved ✓').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('PW1', 'Paperwork: business details save', saved);

  await g.goto(`${BASE}/inbox/documents`);
  await g.getByRole('button', { name: 'Make a sample document' }).click();
  await g.getByRole('button', { name: 'Text it to the customer' }).waitFor({ timeout: 10000 });
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  const sent = await g.getByText('Sent by text ✓').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('PW2', 'Paperwork: sample document texted to the customer', sent);

  const link = (await g.getByTestId('share-link').innerText()).trim();
  const url = `${BASE}${new URL(link).pathname}`;
  const pdfRes = await g.request.get(`${url}/pdf`);
  const head = (await pdfRes.body()).subarray(0, 5).toString();
  check('PW3', 'Paperwork: the private link gives a PDF without logging in', pdfRes.ok() && head === '%PDF-', `${pdfRes.status()} ${head}`);

  await g.getByRole('button', { name: 'Stop this link working' }).click();
  await g.getByRole('button', { name: 'Stop this link working' }).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  const gone = await g.request.get(`${url}/pdf`);
  check('PW4', 'Paperwork: a stopped link no longer works', gone.status() === 404, String(gone.status()));
};
