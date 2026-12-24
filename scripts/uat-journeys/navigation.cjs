// Bottom bar (todayHome): Today · Callers · Diary · Paperwork · More; Customers is a row on Paperwork and on More. Paperwork gathers records and invoices; More has hours, business details, ideas.
// N1: the words you tap are the title you land on, back goes where you came from, and the bottom bar lights the right section.
module.exports = async ({ BASE, g, check }) => {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const h1 = async () => (await g.locator('h1').first().innerText()).trim();
  const activeTab = async () => (await g.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]').innerText().catch(() => '')).replace(/\d+/g, '').trim();
  const backLink = (label) => g.getByRole('link', { name: `Back to ${label}`, exact: true });
  const waitH1 = (name) => g.getByRole('heading', { level: 1, name, exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false);

  await g.goto(`${BASE}/inbox?all=1`);
  const nav = g.getByRole('navigation', { name: 'Main' });
  const tabs = (await nav.getByRole('link').allInnerTexts()).map((t) => t.replace(/\d+/g, '').trim());
  check('NV1', 'Bottom bar: Today, Callers, Diary, Paperwork, More', tabs.join(',') === 'Today,Callers,Diary,Paperwork,More', tabs.join(','));

  await nav.getByRole('link', { name: 'Paperwork' }).click();
  await g.getByRole('heading', { name: 'Paperwork', exact: true }).waitFor({ timeout: 10000 });
  // AP5: starting something is inside each list now (Paperwork → Gas safety records → + New).
  const starts = (await g.getByRole('link', { name: /^Gas safety records/ }).count()) === 1 && (await g.getByRole('link', { name: /^Invoices/ }).count()) === 1;
  // todayHome: Today took the Customers tab; customers are the row on top of Paperwork.
  await g.getByTestId('pw-customers').getByRole('link', { name: /^Customers/ }).click();
  const customersTab = await g.getByRole('heading', { name: 'Customers', exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  const noPaperworkRow = await g.goto(`${BASE}/inbox/paperwork`).then(() => g.getByRole('main').getByRole('link', { name: /Customers and landlords/ }).count()) === 0;
  check('NV2', 'Paperwork: new record / new invoice up top; customers one tap away on the row at the top', starts && customersTab && noPaperworkRow);

  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'More' }).click();
  await g.getByRole('heading', { name: 'More', exact: true }).waitFor({ timeout: 10000 });
  // U3: the answerphone switch is on the Inbox header and Working hours, not on More as well.
  await g.getByRole('link', { name: /Working hours/ }).click();
  await g.getByRole('heading', { name: 'Working hours', exact: true }).waitFor({ timeout: 10000 });
  const sw = await g.getByRole('switch', { name: 'Answerphone' }).count();
  const backS = await backLink('More').count();
  const adminRe = /Gas safety records|Business details|Customers|Invoices|Money/;
  // Only links on the page itself count, not the bottom bar.
  const adminOnHours = (await g.getByRole('link', { name: adminRe }).count()) - (await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: adminRe }).count());
  const awayFirst = await g.locator('summary', { hasText: 'Going away?' }).count();
  check('NV3', 'Working hours page: just the switch, Going away and the hours – no paperwork or business links – and back goes to More', sw === 1 && backS === 1 && adminOnHours === 0 && awayFirst === 1, `admin links: ${adminOnHours}`);

  await backLink('More').click();
  await g.getByRole('link', { name: /Alerts and texts/ }).click();
  const alerts = await g.getByRole('heading', { name: 'Alerts and texts', exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('NV4', 'More → Alerts and texts: ring time, summary text and alerts live on their own page', alerts && (await g.getByText('Send me a summary text at').count()) === 1);

  // Tap every row on a hub page: the title must match the words tapped, the bottom bar must light the right tab,
  // and back must return to the hub. `title` is only set where the row opens a section of another page.
  const tapEvery = async (hub, hubPath, tab, rows) => {
    const bad = [];
    for (const r of rows) {
      await g.goto(`${BASE}${hubPath}`);
      await waitH1(hub);
      const link = g.getByRole('main').getByRole('link', { name: new RegExp(`^${esc(r.tap)}`) }).first();
      if (!(await link.count())) { bad.push(`${r.tap}: no row`); continue; }
      await link.click();
      const want = r.title ?? r.tap;
      if (!(await waitH1(want))) { bad.push(`${r.tap}: landed on "${await h1()}"`); continue; }
      if (r.section && !(await g.getByRole('heading', { name: r.section, exact: true }).count()) && !(await g.locator('details[open] summary', { hasText: r.section }).count())) bad.push(`${r.tap}: no "${r.section}" section`);
      const t = await activeTab();
      if (t !== (r.tab ?? tab)) bad.push(`${r.tap}: bottom bar lit "${t}"`);
      if (r.noBack) continue;
      const b = backLink(hub);
      if (!(await b.count())) { bad.push(`${r.tap}: no "Back to ${hub}"`); continue; }
      await b.click();
      if (!(await waitH1(hub))) bad.push(`${r.tap}: back went to "${await h1()}"`);
    }
    return bad;
  };

  await g.goto(`${BASE}/inbox/paperwork`);
  await waitH1('Paperwork');
  const dueSoon = (await g.getByRole('main').getByRole('link', { name: /^Due soon/ }).count()) > 0;
  const pBad = await tapEvery('Paperwork', '/inbox/paperwork', 'Paperwork', [
    { tap: 'Customers' },
    { tap: 'Gas safety records' },
    { tap: 'Invoices' },
    ...(dueSoon ? [{ tap: 'Due soon', title: 'Jobs', section: 'Due soon', tab: 'Jobs', noBack: true }] : []),
    { tap: 'Documents', title: 'Everything you’ve sent' },
  ]);
  const noCopy = (await g.goto(`${BASE}/inbox/paperwork`).then(() => g.getByRole('link', { name: 'Invoice numbers and prices' }).count())) === 0;
  check('NV5', 'Paperwork: every row lands on the page it names, Paperwork stays lit, back returns to Paperwork; Invoice numbers and prices only in More', pBad.length === 0 && noCopy, pBad.join('; ') || 'copy of Invoice numbers and prices still on Paperwork');

  const sBad = await tapEvery('More', '/inbox/more', 'More', [
    { tap: 'Customers' },
    { tap: 'Working hours' },
    { tap: 'Going away', title: 'Working hours', section: 'Going away?' },
    { tap: 'Alerts and texts' },
    { tap: 'Business details' },
    { tap: 'Invoice numbers and prices' },
    { tap: 'Ideas and questions' },
  ]);
  check('NV6', 'More: every row lands on the page it names, More stays lit, back returns to More', sBad.length === 0, sBad.join('; '));

  // Starting something from a list goes back to that list, not to Paperwork.
  await g.goto(`${BASE}/inbox/invoices`);
  await waitH1('Invoices');
  const settingsCopy = await g.getByRole('link', { name: 'Invoice numbers and prices' }).count();
  await g.getByRole('main').getByRole('link', { name: 'New invoice', exact: true }).click();
  await waitH1('New invoice');
  const invBack = await backLink('Invoices').count();
  await g.goto(`${BASE}/inbox/certificates`);
  await waitH1('Gas safety records');
  await g.getByRole('main').getByRole('link', { name: 'New gas safety record', exact: true }).click();
  await waitH1('New gas safety record');
  const recBack = await backLink('Gas safety records').count();
  check('NV7', 'New invoice from Invoices goes back to Invoices; new record from Gas safety records goes back there; no settings copy on Invoices', invBack === 1 && recBack === 1 && settingsCopy === 0, `invoices back ${invBack}, records back ${recBack}, settings copy ${settingsCopy}`);

  // Change an invoice goes back to that invoice, by its number; the invoice goes back to Invoices.
  await g.goto(`${BASE}/inbox/invoices`);
  await g.getByRole('main').getByRole('link', { name: 'New invoice', exact: true }).click();
  await g.getByTestId('pick-customer').getByRole('link').first().click();
  await g.getByTestId('invoice-lines').getByLabel('How many').nth(1).fill('1');
  await g.getByRole('button', { name: 'Make the invoice' }).click();
  await g.getByTestId('invoice-summary').waitFor({ timeout: 10000 });
  const num = await h1();
  const docBackOk = (await backLink('Invoices').count()) === 1 && (await activeTab()) === 'Paperwork';
  await g.getByRole('link', { name: 'Change the lines' }).click();
  const onEdit = await waitH1(`Change ${num}`);
  const editTab = await activeTab();
  await backLink(num).click();
  const backOnInvoice = await waitH1(num);
  check('NV8', 'Change an invoice: back says the invoice number and returns to it; the invoice goes back to Invoices; Paperwork stays lit', docBackOk && onEdit && editTab === 'Paperwork' && backOnInvoice, `${num} doc back ok ${docBackOk}, edit ${onEdit}/${editTab}, back ${backOnInvoice}`);

  // Everything you've sent: opening one there goes back there.
  await g.goto(`${BASE}/inbox/documents`);
  await waitH1('Everything you’ve sent');
  await g.getByRole('main').getByRole('link', { name: new RegExp(esc(num)) }).first().click();
  await waitH1(num);
  const sentBack = await backLink('Everything you’ve sent').count();
  await backLink('Everything you’ve sent').click().catch(() => {});
  const sentReturn = await waitH1('Everything you’ve sent');
  check('NV9', 'Everything you’ve sent: open one, back returns to Everything you’ve sent', sentBack === 1 && sentReturn);
};
