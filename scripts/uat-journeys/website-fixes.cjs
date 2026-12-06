// W1: website form errors get focus, quote buttons pre-pick New boiler, one name per action.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/site/gary-gas`);
  await page.locator('input[name=name]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);

  // 1. An empty send focuses "Your name"
  await page.getByRole('button', { name: /^Send to/ }).click();
  await page.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('name') === 'name', null, { timeout: 10000 }).catch(() => {});
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('name'));
  check('WS1', 'Website: an empty send puts focus on Your name', focused === 'name', String(focused));

  // 2. Hero quote button shows the boiler questions
  await page.getByRole('link', { name: 'Get a boiler quote' }).first().click();
  await page.getByText('About your current boiler').waitFor({ timeout: 10000 }).catch(() => {});
  const shown = await page.getByText('About your current boiler').isVisible().catch(() => false);
  const picked = await page.locator('select[name=jobType]').inputValue();
  check('WS2', 'Website: Get a boiler quote pre-picks New boiler and shows its questions', shown && picked === 'install', picked);

  // 3. One name per action
  const quoteLinks = await page.getByRole('link', { name: 'Get a boiler quote' }).count();
  const msgBar = await page.getByTestId('site-mobile-bar').getByRole('link', { name: 'Message Gary' }).count();
  const old = await page.getByText(/Ask for a boiler quote|Send enquiry/).count();
  check('WS3', 'Website: both quote buttons and the phone bar use the same names', quoteLinks === 2 && msgBar === 1 && old === 0, `${quoteLinks}/${msgBar}/${old}`);
  await page.close();
};
