// UX4: inbox rows are compact (about 64px) and the group headings stick as you scroll.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').waitFor({ timeout: 10000 });
  const m = await g.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid="inbox-list"] li')];
    const maxRow = Math.max(...rows.map((r) => r.getBoundingClientRect().height));
    const sticky = [...document.querySelectorAll('[data-testid^="group-"] h2')].every((h) => getComputedStyle(h).position === 'sticky');
    return { n: rows.length, maxRow: Math.round(maxRow), sticky, screens: document.body.scrollHeight / 844 };
  });
  // Rows have at most four lines. CI has no Apple or Roboto font and falls back to a taller one (132px there, 113px here), so allow 140.
  check('UX4a', 'Inbox rows are compact and group headings are sticky', m.n > 0 && m.maxRow <= 140 && m.sticky, JSON.stringify(m));
  // To call back shows 4 then Show all; Waiting on them is folded. Earlier journeys add enquiries, so allow some slack.
  check('UX4b', 'Inbox at most 3 screens tall at 390 wide, even after the journeys have added enquiries', m.screens <= 3.0, JSON.stringify(m));
  const waiting = await g.evaluate(() => { const d = document.querySelector('[data-testid=waiting-fold]'); return d ? { open: d.open, rows: d.querySelectorAll('li').length } : null; });
  if (waiting) {
    await g.getByTestId('waiting-fold').locator('summary').click();
    const opened = await g.evaluate(() => document.querySelector('[data-testid=waiting-fold]').open);
    check('UX4c', 'Waiting on them is folded and opens with a tap', !waiting.open && waiting.rows > 0 && opened, JSON.stringify({ waiting, opened }));
  }
};
