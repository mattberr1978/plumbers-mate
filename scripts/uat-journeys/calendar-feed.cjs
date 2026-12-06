// C5: bookings in Gary's phone calendar – a private .ics link in Settings.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/inbox/settings/calendar`);
  const btn = page.getByTestId('calendar-add');
  await btn.waitFor({ timeout: 10000 }).catch(() => {});
  const href = (await btn.getAttribute('href').catch(() => '')) || '';
  check('CAL1', 'Calendar: Settings has an "Add to my phone calendar" button with a private link', /^webcal:\/\/.+\/cal\/[\w-]{20,}\.ics$/.test(href), href);

  const res = await page.request.get(href.replace(/^webcal:/, 'http:').replace(/^http:\/\/[^/]+/, BASE));
  const body = await res.text();
  check('CAL2', 'Calendar: the link serves a calendar with no phone numbers', res.status() === 200 && body.startsWith('BEGIN:VCALENDAR') && !/\+?44\s?7\d{3}|07\d{3}\s?\d{6}/.test(body), `${res.status()}`);

  const bad = await page.request.get(`${BASE}/cal/not-a-real-secret-not-a-real-secret.ics`);
  check('CAL3', 'Calendar: a wrong link is a 404', bad.status() === 404, `${bad.status()}`);
  await page.close();
};
