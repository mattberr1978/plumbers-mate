// F1: the simulator sends a WhatsApp message with a photo; it lands in the inbox labelled WhatsApp, and the reply shows as WhatsApp in the outbox.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
module.exports = async ({ BASE, sim, g, check, setCaller }) => {
  const box = sim.getByTestId('sim-whatsapp');
  const shown = await box.waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('WA1', 'WhatsApp: the simulator has a "Customer sends a WhatsApp" box', shown);
  if (!shown) return;
  await setCaller('07700 900447');
  await sim.getByLabel('Inbound WhatsApp').fill('Hi, boiler not working, no heating or hot water. SE13 5AB');
  await sim.getByLabel('WhatsApp photo').setInputFiles({ name: 'boiler.png', mimeType: 'image/png', buffer: PNG });
  await sim.getByRole('button', { name: /Send WhatsApp from/ }).click();
  await sim.waitForTimeout(2600);
  const replies = await sim.getByTestId('outbox-whatsapp').filter({ hasText: '+447700900447' }).count();
  check('WA2', 'WhatsApp: the reply shows as WhatsApp in the outbox', replies > 0, `${replies} WhatsApp replies`);

  await g.goto(`${BASE}/inbox?all=1`);
  const row = g.getByTestId('inbox-list').locator('li').filter({ has: g.getByTestId('whatsapp-label') }).first();
  const inInbox = await row.waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('WA3', 'WhatsApp: the enquiry is in the inbox labelled WhatsApp', inInbox);
  if (!inInbox) return;
  await row.locator('a').first().click();
  await g.getByTestId('job-photos').locator('summary').click({ timeout: 10000 }).catch(() => {}); // photos are folded on the job page
  const body = await g.locator('main').innerText();
  const photos = await g.getByTestId('job-photos').locator('img').count().catch(() => 0);
  check('WA4', 'WhatsApp: the job page says "via WhatsApp" and has the photo', body.includes('via WhatsApp') && photos > 0, `photos=${photos}`);
};
