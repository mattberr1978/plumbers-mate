// A no-heat customer is asked for boiler photos in the first text; the three labelled photos show on the enquiry.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
module.exports = async ({ BASE, g, check, textsTo }) => {
  const page = await g.context().newPage();
  await page.goto(`${BASE}/site/gary-gas`);
  await page.locator('input[name=name]').fill('Pia Photo');
  await page.locator('input[name=phone]').fill('07700 900951');
  await page.locator('input[name=postcode]').fill('SE12 8AA');
  await page.locator('select[name=jobType]').selectOption('no_heat');
  await page.locator('input[name=photo_badge]').waitFor({ state: 'attached', timeout: 10000 });
  const hintsOk = (await page.locator('form').innerText()).includes('The sticker with the model on it');
  await page.getByRole('button', { name: /^Send to/ }).click();
  await page.getByRole('status').waitFor({ timeout: 15000 });
  const t = await textsTo('+447700900951');
  const link = (t.map((m) => m.body || m.text || JSON.stringify(m)).join(' ').match(/\/i\/[\w-]+/) || [])[0];
  check('BP1', 'No-heat enquiry: first text asks for boiler, data badge and pipework photos', !!link && JSON.stringify(t).includes('data badge'), JSON.stringify(t).slice(0, 200));
  check('BP2', 'Website form shows a picture hint for each photo', hintsOk);
  if (link) {
    await page.goto(`${BASE}${link}`);
    await page.locator('input[name=photo_boiler]').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: PNG });
    await page.locator('input[name=photo_badge]').setInputFiles({ name: 'd.png', mimeType: 'image/png', buffer: PNG });
    await page.locator('input[name=photo_pipework]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: /^Send to/ }).click();
    await page.getByText(/has your details/).waitFor({ timeout: 15000 });
  }
  await page.close();
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Pia' }).first().locator('a').first().click();
  await g.getByTestId('job-photos').locator('summary').click({ timeout: 10000 }).catch(() => {}); // AP3: photos are folded on the job page
  await g.getByText('Data badge').first().waitFor({ timeout: 10000 }).catch(() => {});
  const body = await g.locator('main').innerText();
  check('BP3', 'Photos show on the enquiry labelled Boiler / Data badge / Pipework', ['Boiler', 'Data badge', 'Pipework'].every((l) => body.includes(l)));
};
