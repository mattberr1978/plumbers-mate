// A customer says how they heard about Gary on the website form; it shows on the enquiry.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.goto(`${BASE}/site/gary-gas`);
  await page.locator('select[name=heardAbout]').waitFor({ timeout: 10000 });
  await page.locator('input[name=name]').fill('Hana Heard');
  await page.locator('input[name=phone]').fill('07700 900931');
  await page.locator('input[name=postcode]').fill('SE12 8AA');
  await page.locator('select[name=jobType]').selectOption('plumbing');
  await page.locator('select[name=heardAbout]').selectOption('van');
  await page.getByRole('button', { name: /^Send to/ }).click();
  await page.getByRole('status').waitFor({ timeout: 15000 });
  await page.close();
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Heard' }).first().locator('a').first().click();
  await g.getByText('Heard about us').waitFor({ timeout: 10000 });
  check('HA1', 'Website form "How did you hear" answer shows on the enquiry', (await g.locator('dl').first().innerText()).includes('Saw the van'));
};
