// Z2 fault finder: Gary on site with a Greenstar 30i showing EA (Fay Finder, 07700 900991), and an unsafe find
// from the Paperwork page for a job that isn't in the app. Safety first; then KT questions, likely causes with the
// quickest test first, re-ranking on test results, and the fix written up (note, invoice lines, "found it" text).
module.exports = async ({ BASE, g, check, textsTo }) => {
  const page = await g.context().newPage();
  await page.goto(`${BASE}/site/gary-gas`);
  await page.locator('input[name=name]').fill('Fay Finder');
  await page.locator('input[name=phone]').fill('07700 900991');
  await page.locator('input[name=postcode]').fill('SE12 8AA');
  await page.locator('select[name=jobType]').selectOption('no_heat');
  await page.locator('textarea[name=message]').fill('My Worcester Greenstar 30i is showing EA, no heating or hot water');
  await page.getByRole('button', { name: /^Send to/ }).click();
  await page.getByRole('status').waitFor({ timeout: 15000 });
  await page.close();

  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Fay Finder' }).first().locator('a').first().click();
  await g.waitForURL(/\/inbox\/[0-9a-f-]{36}$/, { timeout: 10000 });
  const btn = g.getByTestId('fault-finder');
  check('FF1', 'Fault finder: a Fault finder button on the job', await btn.isVisible().catch(() => false));
  await btn.click().catch(() => {});
  await g.waitForURL(/\/inbox\/fault-finder\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});

  const stepText = async (id) => (await g.getByTestId(id).innerText({ timeout: 5000 }).catch(() => '')) || '';
  // Tap an answer and wait until the step line or the question (in that section) changes.
  const tap = async (scope, name) => {
    const snap = () => g.evaluate((sc) => (document.querySelector('[data-testid=ff-step]')?.textContent ?? '') + '|' + (document.querySelector(`[data-testid=${sc}] h2`)?.textContent ?? ''), scope);
    const before = await snap();
    await g.getByTestId(scope).getByRole('button', { name, exact: true }).first().click();
    await g.waitForFunction(([sc, b]) => (document.querySelector('[data-testid=ff-step]')?.textContent ?? '') + '|' + (document.querySelector(`[data-testid=${sc}] h2`)?.textContent ?? '') !== b, [scope, before], { timeout: 10000 }).catch(() => {});
  };

  const s1 = await stepText('ff-safety');
  check('FF2', 'Fault finder: starts with the safety check – gas first, Yes / No / Not sure, can’t skip',
    /Safety first/.test(s1) && /smell of gas/.test(s1) && /Safety check 1 of 3/.test(await stepText('ff-step')) && !(await g.getByTestId('ff-problem').isVisible().catch(() => false)), s1.slice(0, 120));
  const asked = [];
  for (let i = 0; i < 3; i++) { asked.push(await g.getByTestId('ff-safety').locator('h2').innerText().catch(() => '')); await tap('ff-safety', 'No'); }
  const statement = await g.getByTestId('ff-problem').locator('textarea[name=statement]').inputValue().catch(() => '');
  const mm = await g.getByTestId('ff-problem').locator('input[name=makeModel]').inputValue().catch(() => '');
  check('FF3', 'Fault finder: gas → CO → spillage, then the problem pre-filled from what we know (make, model, EA)',
    /gas/.test(asked[0]) && /carbon monoxide/.test(asked[1]) && /spillage/.test(asked[2]) && /Worcester Bosch/.test(mm) && /EA/.test(statement), `${JSON.stringify(asked)} | ${mm} | ${statement}`);

  await g.getByTestId('ff-problem').getByRole('button', { name: 'Next' }).click();
  await g.getByTestId('ff-fact').waitFor({ timeout: 10000 }).catch(() => {});
  const q1 = await g.getByTestId('ff-fact').locator('h2').innerText().catch(() => '');
  // EA is a no-flame lockout, so the fault code already says "locks out"; the pressure holds.
  await tap('ff-fact', 'No – it holds');
  const q2 = await g.getByTestId('ff-fact').locator('h2').innerText().catch(() => '');
  check('FF4', 'Fault finder: asks the most useful next question, one at a time (not all of them)', /pressure dropping/.test(q1) && /asked to fire/.test(q2), `${q1} → ${q2}`);
  await g.getByRole('button', { name: 'That’s enough – show likely causes' }).click();
  await g.getByTestId('ff-changes').waitFor({ timeout: 10000 }).catch(() => {});
  await g.getByTestId('ff-changes').getByRole('button', { name: 'Next' }).click();
  await g.getByTestId('ff-causes').waitFor({ timeout: 10000 }).catch(() => {});
  const causes = async () => g.getByTestId('ff-cause').allInnerTexts().catch(() => []);
  const c1 = await causes();
  const idx = (list, re) => list.findIndex((t) => re.test(t));
  check('FF5', 'Fault finder: likely causes, each with why it fits and the quickest test first (inlet pressure before the gas valve)',
    c1.length >= 3 && /Test first/.test(c1[0]) && idx(c1, /inlet working pressure/i) >= 0 && idx(c1, /inlet working pressure/i) < idx(c1, /^\d+\. Gas valve/m), c1.map((t) => t.split('\n')[0]).join(' | '));

  const first = c1[0].split('\n')[0].replace(/^\d+\.\s*/, '');
  await g.getByTestId('ff-cause').first().getByRole('button', { name: 'Tested OK' }).click();
  await g.waitForFunction((f) => !(document.querySelector('[data-testid=ff-cause]')?.textContent ?? '').includes(f), first, { timeout: 10000 }).catch(() => {});
  const c2 = await causes();
  check('FF6', 'Fault finder: tested OK re-ranks the list – that cause drops to the bottom', c2.at(-1)?.includes(first) && /Tested OK/.test(c2.at(-1) ?? ''), `${first} | ${c2.map((t) => t.split('\n')[0]).join(' | ')}`);

  const fix = g.getByTestId('ff-fix');
  await fix.locator('select[name=cause]').selectOption({ label: 'Ignition or flame sensing electrode' }).catch(() => {});
  await fix.locator('input[name=fixed]').fill('Replaced the ignition electrode');
  await fix.locator('textarea[name=parts]').fill('Ignition electrode');
  await fix.getByRole('button', { name: 'Fixed – write it up' }).click();
  await g.getByTestId('ff-done').waitFor({ timeout: 10000 }).catch(() => {});
  const note = await stepText('ff-note');
  const draft = await g.getByTestId('ff-text').locator('textarea').inputValue().catch(() => '');
  await g.getByTestId('ff-text').getByRole('button', { name: 'Send text' }).click().catch(() => {});
  await g.getByTestId('ff-text-sent').waitFor({ timeout: 10000 }).catch(() => {});
  const texts = JSON.stringify(await textsTo('+447700900991'));
  check('FF7', 'Fault finder: the fix becomes the job note, and a one-tap "Found it – … All sorted and working safely now." text',
    /Problem: .*EA/.test(note) && /Fix: Replaced the ignition electrode/.test(note) && /tested OK/.test(note) && /^Found it – the ignition electrode had worn\. All sorted and working safely now\.$/.test(draft) && texts.includes('Found it – the ignition electrode had worn'),
    `${note.slice(-160)} | ${draft}`);

  await g.getByTestId('ff-invoice').click().catch(() => {});
  await g.waitForURL(/\/inbox\/invoices\/new/, { timeout: 10000 }).catch(() => {});
  const url = g.url();
  // No saved customer for this job yet: pick one, the parts come along.
  await g.getByTestId('pick-customer').locator('a').first().click().catch(() => {});
  await g.waitForURL(/customer=/, { timeout: 10000 }).catch(() => {});
  const carried = await g.getByTestId('ff-lines').isVisible().catch(() => false);
  const values = await g.locator('input').evaluateAll((els) => els.map((e) => e.value)).catch(() => []);
  check('FF8', 'Fault finder: the Invoice button carries the parts over as lines (no retyping)', /ff=/.test(url) && carried && values.includes('Ignition electrode'), url);

  // Back on the job: the note is kept there.
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Fay Finder' }).first().locator('a').first().click().catch(() => {});
  await g.waitForURL(/\/inbox\/[0-9a-f-]{36}$/, { timeout: 10000 }).catch(() => {});
  const summary = await stepText('ff-summary');
  check('FF9', 'Fault finder: the job shows the fault finder note', /Fault finder: Ignition or flame sensing electrode/.test(summary) && /Replaced the ignition electrode/.test(summary), summary.slice(0, 160));

  // ---- Unsafe, from the Paperwork page (a job not in the app) ----
  await g.goto(`${BASE}/inbox/paperwork`, { waitUntil: 'networkidle' });
  await g.getByTestId('paperwork-fault-finder').waitFor({ timeout: 10000 });
  await Promise.all([g.waitForURL(/\/inbox\/fault-finder\/[0-9a-f-]{36}/, { timeout: 20000 }).catch(() => {}), g.getByTestId('paperwork-fault-finder').click()]);
  await g.getByTestId('ff-safety').waitFor({ timeout: 10000 }).catch(() => {});
  await tap('ff-safety', 'No');
  await tap('ff-safety', 'No');
  await tap('ff-safety', 'Yes');
  const stop = await stepText('ff-unsafe');
  await g.getByTestId('ff-notice').click().catch(() => {});
  await g.waitForURL(/\/inbox\/certificates\/notice\//, { timeout: 10000 }).catch(() => {});
  const wrong = await g.locator('[name=whatsWrong]').inputValue().catch(() => '');
  check('FF10', 'Fault finder: spillage or scorching → stop, Unsafe Situations Procedure, straight to a warning notice filled in with what was found',
    /Unsafe Situations Procedure/.test(stop) && /spillage or scorching/i.test(wrong), `${stop.slice(0, 120)} | ${wrong}`);
};
