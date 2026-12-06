// W3: the "engineer's notebook" website – live strip with the emergency line kept, example safety tag, job sheet form.
module.exports = async ({ BASE, g, check }) => {
  const page = await g.context().newPage();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${BASE}/site/gary-gas`);
  await page.getByTestId('site-live-strip').waitFor({ timeout: 10000 }).catch(() => {});

  const strip = page.getByTestId('site-live-strip');
  const status = (await strip.getByTestId('site-status').textContent().catch(() => '')) || '';
  const note = await strip.getByRole('link', { name: 'Leave a note' }).getAttribute('href').catch(() => null);
  const gasLine = await page.getByRole('note').filter({ hasText: 'Smell gas?' }).isVisible().catch(() => false);
  check('NB1', 'Notebook website: yellow live strip with Gary’s status and Leave a note, gas emergency line still shown', /Gary’s|Away until/.test(status) && note === '#enquiry' && gasLine, `${status} / ${note} / ${gasLine}`);

  const h1 = (await page.getByRole('heading', { level: 1 }).textContent().catch(() => '')) || '';
  const tag = (await page.getByRole('figure', { name: /What you get after every check/ }).textContent().catch(() => '')) || '';
  check('NB2', 'Notebook website: "Boilers sorted in Lee." and the safety tag is marked as an example', /Boilers\s+sorted in\s+Lee\./.test(h1) && tag.includes('Example') && tag.includes('Safe to use'), `${h1} / ${tag.slice(0, 60)}`);

  await page.locator('input[name=name]').fill('Nora Notebook');
  await page.locator('input[name=phone]').fill('07700 900961');
  await page.locator('input[name=postcode]').fill('SE12 8AA');
  await page.locator('select[name=jobType]').selectOption('plumbing');
  const sheet = await page.getByText('Job sheet No. 0001').isVisible().catch(() => false);
  await page.getByRole('button', { name: /^Send to Gary/ }).click();
  const sent = await page.getByText('Thanks – Gary has your details.').waitFor({ timeout: 15000 }).then(() => true, () => false);
  check('NB3', 'Notebook website: the job sheet sends to Gary like before', sheet && sent, `${sheet}/${sent}`);
  await page.close();
};
