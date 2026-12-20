// UX5: a customer at a glance – the demo landlord Dele Okafor (three houses, gas checks coming due) shows one summary
// line, + New job as the main action, four folded rows with Properties open, and fits in 1.3 screens with all folded.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  await g.goto(`${BASE}/inbox/customers?q=Dele`);
  await g.getByTestId('customers-list').getByText('Dele Okafor').first().click();
  const there = await wait(g.getByTestId('customer-glance'));
  const line = there ? await g.getByTestId('customer-glance').innerText() : '';
  const folds = await g.locator('details[data-testid^="fold-"]').evaluateAll((ds) => ds.map((d) => `${d.dataset.testid}:${d.open ? 'open' : 'shut'}`));
  check('CG1', 'Customer at a glance: one line “3 properties · next check due …”, then folded Properties · Jobs · Gas safety records · Invoices, with Properties open because a check is due',
    /^3 properties · next check due \d{1,2} [A-Z][a-z]{2}/.test(line) && folds.join(',') === 'fold-properties:open,fold-jobs:shut,fold-records:shut,fold-invoices:shut',
    JSON.stringify({ line, folds }));

  await g.locator('details[data-testid^="fold-"]').evaluateAll((ds) => ds.forEach((d) => { d.open = false; }));
  const screens = await g.evaluate(() => document.body.scrollHeight / 844);
  await g.getByTestId('fold-jobs').locator('summary').click();
  const jobsOpen = await wait(g.getByTestId('customer-jobs'));
  check('CG2', 'Customer at a glance: with everything folded the page is at most 1.3 screens at 390×844; a folded row opens in place',
    screens <= 1.3 && jobsOpen, JSON.stringify({ screens: Math.round(screens * 100) / 100, jobsOpen }));

  const href = await g.getByTestId('customer-new-job').getAttribute('href').catch(() => '');
  await g.getByTestId('customer-new-job').click();
  const opened = await g.waitForURL(/\/inbox\/jobs\/new\?customer=/, { timeout: 10000 }).then(() => true, () => false);
  const named = opened && await wait(g.getByText('Dele Okafor').first());
  check('CG3', 'Customer at a glance: + New job opens New job with them already chosen', /^\/inbox\/jobs\/new\?customer=[0-9a-f-]{36}$/.test(href || '') && opened && named, href);
};
