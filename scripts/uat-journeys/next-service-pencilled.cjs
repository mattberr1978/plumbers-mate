// B4: sending a boiler service or gas safety record pencils in next year's visit on the Jobs tab.
// (File name sorts after gas-safety-records-homeowner-service.cjs, which sends Sam Customer's service record at 9 Oak Road.)
module.exports = async ({ BASE, g, check }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);

  await g.goto(`${BASE}/inbox/jobs`);
  const job = g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).first();
  const shown = await wait(job);
  const words = shown ? await job.innerText() : '';
  check('PN1', 'Next service: a sent service record is pencilled in on Jobs (dashed, with the address and when they confirm)',
    shown && /Pencilled in/i.test(words) && words.includes('9 Oak Road') && /Next service – confirm by text in [A-Z][a-z]{2}/.test(words), words.replace(/\s+/g, ' ').slice(0, 160));

  // Tapping it opens the record, which says when.
  await job.getByRole('link').first().click();
  const line = g.getByTestId('next-visit');
  const onRecord = await wait(line);
  const lineText = onRecord ? await line.innerText() : '';
  check('PN2', 'Next service: the record says "Next service pencilled in: <day date year, time>"', /Next service pencilled in:\s*\w{3} \d{1,2} \w{3} 20\d\d, \d/.test(lineText), lineText);

  // Move it a day earlier, then remove it.
  await g.goto(`${BASE}/inbox/jobs`);
  const input = job.locator('input[type=date]');
  const was = await input.inputValue();
  const d = new Date(`${was}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  const to = d.toISOString().slice(0, 10);
  await input.fill(to);
  await job.getByRole('button', { name: 'Move', exact: true }).click();
  const moved = await wait(g.getByText('Moved ✓'));
  const now = await g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).first().locator('input[type=date]').inputValue().catch(() => '');
  check('PN3', 'Next service: Gary can move a pencilled-in visit to another day', moved && now === to, `${was} → ${now}`);

  await g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).first().getByRole('button', { name: 'Remove', exact: true }).click();
  const gone = await g.getByTestId('pencilled-job').filter({ hasText: 'Sam Customer' }).first().waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false);
  check('PN4', 'Next service: Gary can remove a pencilled-in visit in one tap', gone);
};
