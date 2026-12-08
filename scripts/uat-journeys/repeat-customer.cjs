// A customer Gary has already dealt with gets in touch again: the inbox row and the enquiry say "Seen before".
// Uses caller 07700 900921. A completely new caller (07700 900922) must not show the note.
module.exports = async ({ BASE, g, check, setCaller, text }) => {
  await setCaller('07700 900921');
  await text('Hi it\'s Pat Elmwood, boiler service please, 3 Elm Road SE12 8AA');
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Elmwood' }).first().locator('a').first().click();
  await g.getByRole('button', { name: 'Done' }).click();
  await g.getByRole('button', { name: 'Put back in my list' }).waitFor({ timeout: 10000 });
  await text('Hi it\'s Pat Elmwood again, boiler is making a noise, 3 Elm Road SE12 8AA');
  await setCaller('07700 900922');
  await text('Hello, first time, can you look at a dripping tap? SE12 8AA');
  await g.goto(`${BASE}/inbox?all=1`);
  const notes = await g.getByTestId('seen-before').allInnerTexts();
  check('RC1', 'Repeat customer: inbox row shows "Seen before · 1 job" for a returning number, and only that one', notes.length === 1 && /^Seen before · 1 job · last:/.test(notes[0]), notes.join(' | '));
  await g.getByTestId('inbox-list').locator('li').filter({ has: g.getByTestId('seen-before') }).locator('a').first().click();
  const link = g.getByTestId('seen-before');
  await link.waitFor({ timeout: 10000 });
  const here = g.url();
  await link.click();
  await g.waitForURL((u) => u.toString() !== here, { timeout: 10000 });
  check('RC2', 'Repeat customer: the note on the enquiry links to the earlier job', /\/inbox\/[0-9a-f-]{36}$/.test(g.url()));
};
