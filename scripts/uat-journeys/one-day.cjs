// OD: one day, one list (oneDay). Own jobs and contract jobs sit together on the day, each tagged; a contract job goes
// back to its day and can start its gas safety record in one tap – once, never twice.
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, ms = 10000) => loc.waitFor({ timeout: ms }).then(() => true, () => false);
  const one = (loc) => loc.innerText().then((s) => s.replace(/\s+/g, ' ').trim(), () => '');
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  await g.goto(`${BASE}/inbox/jobs/day/${day}`);
  await wait(g.getByTestId('round-stops'));
  const own = await g.getByTestId('round-stop').count();
  const theirs = await g.getByTestId('contract-job').count();
  const ownTag = await one(g.getByTestId('round-stop').first().getByTestId('job-tag'));
  const theirTag = await one(g.getByTestId('contract-job').first().getByTestId('job-tag'));
  const total = await one(g.getByTestId('round-total'));
  const noListGroup = (await g.getByText('Lists of addresses').count()) === 0;
  check('OD1', 'A day is one list: own jobs tagged Private, contract jobs tagged with the contractor, counted together',
    own > 0 && theirs > 0 && ownTag === 'Private' && theirTag.length > 0 && theirTag !== 'Private' && total.startsWith(`${own + theirs} jobs`) && noListGroup, JSON.stringify({ own, theirs, ownTag, theirTag, total }));

  // A gas safety check that isn't finished: its page says whose it is and goes back to the day.
  const job = g.getByTestId('contract-job').filter({ hasText: 'Gas safety check' }).filter({ hasNotText: 'Done ✓' }).last();
  const jobHref = await job.locator('a').first().getAttribute('href');
  await g.goto(`${BASE}${jobHref}`);
  const tagOnPage = await one(g.locator('header').getByTestId('job-tag'));
  const back = await g.getByRole('link', { name: /^Back to/ }).getAttribute('href');
  check('OD2', 'A contract job’s page shows the contractor’s tag and goes back to its day', tagOnPage === theirTag && back === `/inbox/jobs/day/${day}`, JSON.stringify({ tagOnPage, back }));

  // One tap → a draft record with the address and the job number, tagged Contract; doing it again opens the same one.
  await g.getByTestId('start-stop-record').click();
  await g.waitForURL(/\/inbox\/certificates\/[0-9a-f-]{36}$/, { timeout: 15000 });
  const recordUrl = new URL(g.url()).pathname;
  const head = await one(g.locator('header'));
  const firstSection = await one(g.locator('main').getByText(/Landlord, property and date/).locator('..'));
  await g.goto(`${BASE}${jobHref}`);
  const kept = await g.getByTestId('stop-record').getAttribute('href').catch(() => '');
  check('OD3', 'Start the record: one tap, address and job number filled, tagged with the contractor, and never made twice',
    /Job [A-Z0-9]+/.test(head) && head.includes(theirTag) && /Landlord to add/.test(firstSection) && kept === recordUrl && (await g.getByTestId('start-stop-record').count()) === 0, JSON.stringify({ head, firstSection, kept, recordUrl }));

  // The records list tags it too.
  await g.goto(`${BASE}/inbox/certificates`);
  const tagged = await g.getByTestId('drafts-list').getByTestId('job-tag').count().catch(() => 0);
  check('OD4', 'Gas safety records: a contract job’s record is tagged with the contractor', tagged > 0, String(tagged));
};
