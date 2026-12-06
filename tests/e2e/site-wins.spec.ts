import { test, expect } from '@playwright/test';

// W2: a website that wins the job.
test('Gary\'s website: live status, FAQ with schema, business schema and area links', async ({ page }) => {
  await page.goto('/site/gary-gas');

  await expect(page.getByTestId('site-status')).toHaveText(/Gary’s (free to talk now|on a job|finished for today|off today)|Away until/);

  const faq = page.getByRole('region', { name: 'Questions people ask' });
  await faq.getByText('How long does a boiler service take?').click();
  await expect(faq.getByText(/About an hour/)).toBeVisible();
  await expect(faq.getByText(/free|price/i)).toHaveCount(0);

  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t));
  const biz = ld.find((x) => x['@type'] === 'Plumber');
  expect(biz.identifier.value).toBeTruthy();
  expect(biz.openingHoursSpecification.length).toBeGreaterThan(0);
  expect(ld.find((x) => x['@type'] === 'FAQPage').mainEntity.length).toBeGreaterThanOrEqual(3);

  // Demo: the tidy placeholder where job photos will go.
  await expect(page.getByText('Your job photos appear here', { exact: false })).toBeVisible();

  await page.getByRole('list', { name: 'Areas covered' }).getByRole('link', { name: 'Hither Green' }).click();
  await expect(page).toHaveURL(/\/site\/gary-gas\/hither-green$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gas engineer in Hither Green');
  await expect(page.locator('input[name=name]')).toBeVisible();
  await expect(page).toHaveTitle(/Gas engineer in Hither Green/);
});

test('an area Gary doesn\'t cover is a not-found page', async ({ page }) => {
  const res = await page.goto('/site/gary-gas/croydon');
  expect(res!.status()).toBe(404);
});
