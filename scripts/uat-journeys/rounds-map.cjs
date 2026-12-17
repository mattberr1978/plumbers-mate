// SR3: round map, driving times and "Fill this day". Runs after round-offers.cjs (file-name order), so Rita
// Renter-Owner's visit is booked on an SE12 round day (a Tuesday) by then. Service days are on in the demo.
// The map uses OpenFreeMap tiles; headless Chromium draws it with SwiftShader. If there's no WebGL the map hides
// itself and the list still works, so the canvas is logged rather than required.
module.exports = async ({ BASE, g, check, textsTo }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);

  // RM1: Jobs → a day heading's "Map & route" → numbered stops with the drive from home, and a map.
  await g.goto(`${BASE}/inbox/jobs`);
  // N4: each coming day is a card on the Diary; its heading opens the day page.
  const link = g.locator('[data-testid=round-row], [data-testid=day-map-link]').first();
  const hasLink = await wait(link);
  if (hasLink) await link.click();
  const listed = hasLink && (await wait(g.getByTestId('round-stop').first()));
  const legs = listed ? (await g.getByTestId('round-leg').allInnerTexts()).join(' | ') : '';
  const total = listed ? await g.getByTestId('round-total').innerText() : '';
  const canvas = listed && (await wait(g.locator('[data-testid=round-map] canvas'), 15000));
  check('RM1', 'Round map: Jobs → "Map & route" on a day → numbered stops, "min drive" from home, the day\'s total (map drawn where WebGL works)',
    listed && /\d+ min drive/.test(legs) && /\d+ (visits?|jobs?) · .*\d+ min driving/.test(total),
    JSON.stringify({ url: g.url().replace(BASE, ''), total, legs: legs.slice(0, 120), canvas }));

  // RM2: each stop has its own Directions link (one stop each, never a multi-stop route).
  const dir = listed ? await g.getByTestId('stop-directions').first().getAttribute('href') : null;
  check('RM2', 'Round map: a stop\'s Directions opens Google Maps to that one address', /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/.test(dir ?? '') && !/waypoints/.test(dir ?? ''), dir ?? 'no link');

  // RM3: N4 – each coming day is a card on the Diary saying where its jobs are ("Lee & Eltham · 3 jobs"), opening its day page.
  await g.goto(`${BASE}/inbox/jobs`);
  const rows = g.getByTestId('day-map-link');
  const hasRows = await wait(rows.first());
  const rowText = hasRows ? (await rows.first().innerText()).replace(/\s+/g, ' ') : '';
  const href = hasRows ? await rows.first().getAttribute('href') : null;
  if (hasRows) await rows.first().click();
  const opened = hasRows && (await wait(g.getByTestId('round-stops')));
  const heading = opened ? await g.locator('h1').first().innerText() : '';
  const where = opened ? await g.getByTestId('day-kind').innerText().catch(() => '') : '';
  check('RM3', 'Days build themselves: each Diary day says where its jobs are and how many, and opens that day\'s page (no service days)',
    /\d+ jobs?/.test(rowText) && !/Service day/.test(rowText) && /^\/inbox\/jobs\/day\/\d{4}-\d{2}-\d{2}$/.test(href ?? '') && opened && where.trim().length > 0,
    JSON.stringify({ rowText: rowText.slice(0, 100), href, heading }));

  // RM4: Fill this day. A new landlord record (checked 11 months ago, so due next month) in SE12: open the coming days
  // until one offers her in "Fill this day", tick only her, send → she gets the offer text.
  await newRecord(g, wait);
  const FIONA = '+447700900371';
  await g.goto(`${BASE}/inbox/jobs`);
  await wait(rows.first());
  const hrefs = (await rows.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).slice(0, 8);
  let found = null;
  for (const h of hrefs) {
    await g.goto(`${BASE}${h}`);
    const fill = g.getByTestId('fill-day');
    if (!(await wait(fill, 3000))) continue;
    if (!((await fill.textContent()) ?? '').includes('Fiona')) continue; // folded shut, so not innerText
    found = h;
    await fill.locator('summary').click();
    for (const box of await fill.locator('input[type=checkbox]').all()) await box.setChecked(false);
    await fill.locator('label', { hasText: 'Fiona Filler' }).locator('input[type=checkbox]').setChecked(true);
    await g.getByTestId('fill-send').click();
    break;
  }
  const done = found ? await wait(g.getByTestId('fill-done')) : false;
  const doneText = done ? await g.getByTestId('fill-done').innerText() : '';
  const offers = (await textsTo(FIONA)).filter((x) => /Reply YES to book, or OTHER for a different day/.test(x));
  check('RM4', 'Fill this day: "N gaps – customers near this day are due" → tick Fiona → she\'s texted that day now',
    Boolean(found) && /Offered ✓ – 1 visit/.test(doneText) && offers.length === 1,
    JSON.stringify({ found, doneText: doneText.slice(0, 80), offer: (offers[0] ?? '').replace(/\s+/g, ' ').slice(0, 160) }));
};

/** Fiona Filler's landlord record for 3 Elm Road, SE12 8LJ, checked 11 months ago, sent by text. */
async function newRecord(g, wait) {
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 11);
  const checkDate = d.toISOString().slice(0, 10);
  const BASE = new URL(g.url()).origin;
  await g.goto(`${BASE}/inbox/certificates/new`);
  await g.getByRole('link', { name: 'New landlord' }).click();
  await g.getByLabel('First name').fill('Fiona');
  await g.getByLabel('Surname (optional)').fill('Filler');
  await g.getByLabel('Mobile', { exact: true }).fill('07700 900371');
  await g.locator('[name=bill_line1]').fill('5 Hill Road');
  await g.locator('[name=bill_town]').fill('London');
  await g.locator('[name=bill_postcode]').fill('SE12 0AB');
  await g.locator('[name=prop_line1]').fill('3 Elm Road');
  await g.locator('[name=prop_postcode]').fill('SE12 8LJ');
  await g.getByRole('button', { name: 'Save customer' }).click();
  await g.getByRole('button', { name: 'Landlord gas safety record' }).click();
  await g.getByRole('link', { name: /1 · Landlord/ }).click();
  await g.getByLabel('Date of the check').fill(checkDate);
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: 'Add an appliance' }).click();
  await g.getByLabel('Where is it?').fill('Kitchen');
  await g.getByLabel('Type', { exact: true }).fill('Boiler');
  await g.getByLabel('Make', { exact: true }).fill('Demo Boilers');
  await g.getByLabel('Model', { exact: true }).fill('Z3');
  await g.getByLabel('Flue type', { exact: true }).fill('Room sealed');
  await g.getByLabel('Pressure (mbar)').fill('20');
  for (const [q, a] of [['Is it the landlord’s appliance?', 'Yes'], ['Inspected?', 'Yes'], ['Safety device operating correctly?', 'Yes'], ['Ventilation satisfactory?', 'Yes'], ['Flue visual check', 'Pass'], ['Spillage / flue flow test', 'Pass'], ['Appliance serviced?', 'No'], ['Safe to use?', 'Yes']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByRole('button', { name: 'Save appliance' }).click();
  await g.getByTestId('appliances-list').waitFor({ timeout: 10000 });
  await g.getByRole('link', { name: /3 · Installation/ }).click();
  for (const [q, a] of [['Gas tightness test', 'Pass'], ['Emergency control valve accessible?', 'Yes'], ['Protective equipotential bonding satisfactory?', 'Yes'], ['Pipework visual check OK?', 'Yes'], ['CO alarm fitted and tested?', 'Yes'], ['Warning notice issued?', 'No']]) {
    await g.getByRole('group', { name: q }).getByText(a, { exact: true }).click();
  }
  await g.getByRole('button', { name: 'Save' }).click();
  await g.getByRole('link', { name: /4 · Sign/ }).click();
  const pad = g.getByTestId('pad-engineer');
  await pad.waitFor({ timeout: 10000 });
  const box = await pad.boundingBox();
  await g.mouse.move(box.x + 20, box.y + 40); await g.mouse.down();
  await g.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await g.mouse.move(box.x + 180, box.y + 50, { steps: 5 }); await g.mouse.up();
  await g.getByRole('button', { name: 'Save signatures' }).click();
  await g.getByRole('link', { name: 'Looks good – send it' }).click();
  await g.getByRole('button', { name: 'Text it to the customer' }).click();
  await wait(g.getByText('Sent by text ✓'));
}
