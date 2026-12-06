// W2: a website that wins the job – live status line, FAQ, area pages with the enquiry form.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/site/gary-gas`);
  await page.getByTestId('site-status').waitFor({ timeout: 10000 }).catch(() => {});

  const status = (await page.getByTestId('site-status').textContent().catch(() => '')) || '';
  check('WW1', 'Website: a live line says if Gary is free, on a job or away', /free to talk now|call you back|Away until/.test(status), status);

  const faq = page.getByRole('region', { name: 'Questions people ask' });
  await faq.getByText('How often do I need a landlord gas safety certificate?').click().catch(() => {});
  const answer = await faq.getByText(/every 12 months/).isVisible().catch(() => false);
  const faqLd = await page.locator('script[type="application/ld+json"]').evaluateAll((els) => els.some((e) => e.textContent.includes('"FAQPage"')));
  check('WW2', 'Website: questions people ask open with an answer, with FAQ schema for Google', answer && faqLd, `${answer}/${faqLd}`);

  await page.getByRole('list', { name: 'Areas covered' }).getByRole('link', { name: 'Lewisham' }).click();
  await page.waitForURL(/\/site\/gary-gas\/lewisham$/, { timeout: 10000 }).catch(() => {});
  const h1 = await page.getByRole('heading', { level: 1 }).textContent().catch(() => '');
  const form = await page.locator('input[name=name]').isVisible().catch(() => false);
  check('WW3', 'Website: Lewisham has its own page with the enquiry form', page.url().endsWith('/site/gary-gas/lewisham') && h1 === 'Gas engineer in Lewisham' && form, `${page.url()} ${h1}`);
  await page.close();
};
