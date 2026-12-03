// Bottom bar: Inbox · Jobs · Paperwork · Settings. Paperwork gathers records, invoices and customers; Settings has hours, business details, ideas.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox`);
  const nav = g.getByRole('navigation', { name: 'Main' });
  const tabs = (await nav.getByRole('link').allInnerTexts()).map((t) => t.replace(/\d+/g, '').trim());
  check('NV1', 'Bottom bar: Inbox, Jobs, Paperwork, Settings', ['Inbox', 'Jobs', 'Paperwork', 'Settings'].every((t) => tabs.includes(t)), tabs.join(','));

  await nav.getByRole('link', { name: 'Paperwork' }).click();
  await g.getByRole('heading', { name: 'Paperwork', exact: true }).waitFor({ timeout: 10000 });
  const starts = (await g.getByRole('link', { name: 'New gas safety record' }).count()) === 1 && (await g.getByRole('link', { name: 'New invoice' }).count()) === 1;
  await g.getByRole('link', { name: /Customers and landlords/ }).click();
  await g.getByRole('heading', { name: 'Customers', exact: true }).waitFor({ timeout: 10000 });
  const back = await g.getByRole('link', { name: 'Back to Paperwork' }).count();
  check('NV2', 'Paperwork: new record / new invoice up top, customers one tap away, back goes to Paperwork', starts && back === 1);

  await g.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await g.getByRole('heading', { name: 'Settings', exact: true }).waitFor({ timeout: 10000 });
  const sw = await g.getByRole('switch', { name: 'Answerphone' }).count();
  await g.getByRole('link', { name: /Working hours/ }).click();
  await g.getByRole('heading', { name: 'Hours', exact: true }).waitFor({ timeout: 10000 });
  const backS = await g.getByRole('link', { name: 'Back to Settings' }).count();
  check('NV3', 'Settings: answerphone switch, Working hours page goes back to Settings', sw === 1 && backS === 1);
};
