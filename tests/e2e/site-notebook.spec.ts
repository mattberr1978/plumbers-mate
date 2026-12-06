import { test, expect } from '@playwright/test';

// W3: the "engineer's notebook" website.
test('notebook website: live strip, emergency line, hero, example safety tag, pipe run, job sheet, route, van footer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/site/gary-gas');

  // Live strip at the top with the status and a "Leave a note" link to the form; the gas emergency line is never removed.
  const strip = page.getByTestId('site-live-strip');
  await expect(strip.getByTestId('site-status')).toBeVisible();
  await expect(strip.getByRole('link', { name: 'Leave a note' })).toHaveAttribute('href', '#enquiry');
  await expect(page.getByRole('note').filter({ hasText: 'Smell gas?' })).toBeVisible();
  await expect(page.getByRole('link', { name: '0800 111 999' })).toHaveAttribute('href', 'tel:08001119999');

  // Header and hero.
  await expect(page.getByRole('banner')).toContainText(/Gas Safe reg\. \d+/);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Call Gary' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boilers sorted in Lee.');

  // The safety tag is clearly an example, not a real customer's record.
  const tag = page.getByRole('figure', { name: /What you get after every check/ });
  await expect(tag).toContainText('Safe to use');
  await expect(tag).toContainText('Example');

  // Services as a pipe run, New boilers first and highlighted.
  const run = page.getByRole('list', { name: 'Services' });
  await expect(run.getByRole('listitem').first()).toContainText('New boilers');
  await expect(run).toContainText('Quote from photos');
  await expect(run).toContainText('CP12 same day');

  // The form is a job sheet with a yellow send button; the area route links to each area page.
  await expect(page.getByText('Job sheet No. 0001')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send to Gary' })).toBeVisible();
  const route = page.getByRole('list', { name: 'Areas covered' });
  await expect(route.getByRole('link', { name: 'Lee' })).toHaveAttribute('href', '/site/gary-gas/lee');

  // Footer like the side of a van.
  await expect(page.getByRole('contentinfo')).toContainText(/Gary\s*Gas/i);

  // Mobile bar restyled to match, still Call + Message Gary.
  await expect(page.getByTestId('site-mobile-bar').getByRole('link', { name: 'Message Gary' })).toBeVisible();
});

test('notebook website: navy text on the pipe yellow, and the live dot stops for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/site/gary-gas');
  const strip = page.getByTestId('site-live-strip');
  const [bg, fg] = await strip.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
  expect(bg).toBe('rgb(224, 165, 38)');
  expect(fg).toBe('rgb(31, 45, 54)');
  const anim = await page.getByTestId('site-live-dot').evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe('none');
});
