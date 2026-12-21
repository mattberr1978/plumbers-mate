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
  check('UX4a', 'Inbox rows are compact and group headings are sticky', m.n > 0 && m.maxRow <= 125 && m.sticky, JSON.stringify(m));
  // 2.6 screens on a fresh demo; by this point in the run earlier journeys have added enquiries (was 3.9 before UX4).
  check('UX4b', 'Inbox at most 3 screens tall at 390 wide, even after the journeys have added enquiries', m.screens <= 3.0, JSON.stringify(m));
};
