import { test, expect } from '@playwright/test';

test('the call button on Gary\'s website opens the simulator ready to call Gary', async ({ browser }) => {
  const ctx = await browser.newContext({ httpCredentials: { username: 'matt', password: 'admin' } });
  const page = await ctx.newPage();
  await page.goto('/site/gary-gas');
  await page.getByRole('link', { name: /Call 07700 900100/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/sim\?engineer=gary-gas/);
  await expect(page.getByText('You tapped Call on Gary Gas’s website')).toBeVisible();
  await expect(page.getByLabel('Engineer')).toHaveValue(/.+/);
  await expect(page.getByLabel('Engineer').locator('option:checked')).toHaveText('Gary Gas (+447700900100)');
});

test('a missed call becomes a boiler quote Gary can call back', async ({ browser, baseURL }) => {
  // 1. Matt plays the customer in the simulator.
  const admin = await browser.newContext({ httpCredentials: { username: 'matt', password: 'admin' } });
  const sim = await admin.newPage();
  await sim.goto('/admin/sim');
  await sim.getByLabel('Engineer').selectOption({ label: 'Gary Gas (+447700900100)' });
  await sim.getByLabel('Caller').selectOption('+447700900555');
  await sim.getByLabel('Pretend time (London)').first().selectOption('2026-12-02T10:00');

  // 2. Call at Wed 10:00, press 3, leave a message.
  await sim.getByRole('button', { name: '📞 Call' }).click();
  await sim.getByRole('button', { name: '3', exact: true }).click();
  await sim.getByLabel('What the caller says').fill("Hi it's Nadia Brooks, SE3 7AA, new combi please");
  await sim.getByRole('button', { name: 'Leave message' }).click();

  // 3. Outbox shows the ack and the install link.
  const outbox = sim.getByTestId('outbox');
  await expect(outbox).toContainText('Gary will call you back after 3pm today');
  await expect(outbox).toContainText('/i/');
  const link = (await outbox.innerText()).match(/https?:\/\/\S+\/i\/[\w-]+/)![0].replace(/^https?:\/\/[^/]+/, baseURL!);

  // 4. The customer adds boiler details.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const customer = await phone.newPage();
  await customer.goto(link);
  await customer.getByLabel('Type of property').selectOption('house');
  await customer.getByLabel('Bedrooms').fill('3');
  await customer.getByLabel('Bathrooms').fill('1');
  await customer.getByLabel('Current boiler').selectOption('combi');
  await customer.getByLabel('When do you need it?').selectOption('within_month');
  await customer.getByRole('button', { name: 'Send to Gary' }).click();
  await expect(customer.getByText('Thanks – Gary has your details.')).toBeVisible();

  // 5. Gary opens his inbox (demo mode skips the texted code).
  const garyCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const gary = await garyCtx.newPage();
  await gary.goto('/login');
  await gary.getByRole('button', { name: 'Open Gary Gas’s inbox' }).click();

  // The app opens on Today; the bar's Callers tab is the inbox.
  await expect(gary).toHaveURL(/\/inbox\/today$/);
  await gary.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Callers' }).click();

  // 6. The enquiry is in the inbox with area and travel time.
  const row = gary.getByTestId('inbox-list').locator('a', { hasText: 'Nadia Brooks' });
  await expect(row).toContainText('Nadia Brooks');
  await expect(row).toContainText('14 min');

  // 7. Gary calls back through the business number.
  await row.click();
  await expect(gary.getByText('Current boiler')).toBeVisible();
  await gary.getByRole('button', { name: /Call Nadia Brooks/ }).click();
  await expect(gary.getByRole('status')).toHaveText('Answer your phone – we’ll put you through to Nadia Brooks.');
  await expect(outbox).toContainText('to connect him to +447700900555');
});
