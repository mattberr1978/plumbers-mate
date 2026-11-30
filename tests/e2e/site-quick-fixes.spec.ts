import { test, expect } from '@playwright/test';

test('Gary\'s website: Gas Safe link, plain area tags, icons and share card', async ({ page, request }) => {
  await page.goto('/site/gary-gas');

  const gs = page.getByRole('link', { name: /Check it on the Gas Safe Register/ });
  await expect(gs).toHaveAttribute('href', 'https://www.gassaferegister.co.uk/');
  await expect(gs).toHaveAttribute('target', '_blank');

  // Area tags are plain tags (no button look) and the base area says so in words.
  const tags = page.getByRole('list', { name: 'Areas covered' }).getByRole('listitem');
  await expect(tags.first()).toContainText('Based here');
  await expect(tags.nth(1)).not.toContainText('Based here');

  // Share card + icons are in the page head.
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Gary Gas/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /.+/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  const icon = await page.locator('link[rel="icon"]').first().getAttribute('href');
  const res = await request.get(icon!);
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('image/png');
});

test('desktop Meet Gary: Areas sits beside the text without a big gap', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/site/gary-gas');
  const text = page.getByRole('heading', { name: /A local engineer, not a call centre/ });
  const areas = page.getByRole('heading', { name: 'Areas covered' });
  const a = await text.boundingBox();
  const b = await areas.boundingBox();
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(200);
  expect(b!.x).toBeGreaterThan(a!.x);
});
