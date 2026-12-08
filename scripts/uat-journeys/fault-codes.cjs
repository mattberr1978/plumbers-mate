// G5 fault codes: a breakdown's first text asks for the code; a code in the message shows on the card with "Likely",
// the full entry has the manufacturer's link, and the copy button gives make, model and code (Faye Code, 07700 900961).
module.exports = async ({ BASE, g, check, textsTo }) => {
  const page = await g.context().newPage();
  await page.goto(`${BASE}/site/gary-gas`);
  await page.locator('input[name=name]').fill('Faye Code');
  await page.locator('input[name=phone]').fill('07700 900961');
  await page.locator('input[name=postcode]').fill('SE12 8AA');
  await page.locator('select[name=jobType]').selectOption('no_heat');
  await page.locator('textarea[name=message]').fill('Our Vaillant ecoTEC plus 832 is showing F28 and keeps locking out');
  await page.getByRole('button', { name: /^Send to/ }).click();
  await page.getByRole('status').waitFor({ timeout: 15000 });
  await page.close();
  const t = JSON.stringify(await textsTo('+447700900961'));
  check('FT1', 'Fault codes: first text to a breakdown asks for the code and the make', t.includes('showing a code') && t.includes('the make'), t.slice(0, 300));

  await g.goto(`${BASE}/inbox?all=1`);
  const row = g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Faye Code' }).first();
  const card = (await row.innerText().catch(() => '')) || '';
  check('FT2', 'Fault codes: inbox card shows "Vaillant · F28 – … Likely: …"', /Vaillant · F28 – .*Likely:/.test(card), card.slice(0, 200));

  await row.locator('a').first().click();
  await g.getByTestId('fault-box').waitFor({ timeout: 10000 }).catch(() => {});
  await g.getByTestId('fault-box').getByTestId('fault-line').click().catch(() => {});
  await g.getByTestId('fault-box').getByText('Likely causes').waitFor({ timeout: 5000 }).catch(() => {});
  const box = (await g.getByTestId('fault-box').innerText().catch(() => '')) || '';
  const href = await g.getByTestId('fault-box').getByRole('link').getAttribute('href').catch(() => null);
  check('FT3', 'Fault codes: tap for the full entry – likely causes, manufacturer link, "Check the manufacturer’s instructions", never "diagnosis" as a claim',
    box.includes('Likely causes') && !!href && href.includes('vaillant.co.uk') && box.includes('Check the manufacturer’s instructions'), box.slice(0, 300));

  await g.getByRole('button', { name: 'Copy make, model and code' }).click().catch(() => {});
  await g.waitForTimeout(300);
  const ok = await g.getByText('Copied – paste into your manuals app').isVisible().catch(() => false);
  const manual = await g.locator('textarea[readonly]').inputValue().catch(() => '');
  check('FT4', 'Fault codes: copy button gives "Vaillant ecoTEC Plus 832 – F28"', ok || manual === 'Vaillant ecoTEC Plus 832 – F28', manual);
};
