// UX6: the run screen – everything above "Then" fits one phone screen; the map and results are folded.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${BASE}/inbox/route`);
  await g.getByTestId('route-days').locator('a').first().click();
  await g.getByTestId('next-stop').waitFor({ timeout: 10000 }).catch(() => {});
  const m = await g.evaluate(() => {
    const then = document.getElementById('then');
    return {
      above: then ? then.getBoundingClientRect().top + window.scrollY : -1,
      mapOpen: document.querySelector('[data-testid=route-map-fold]')?.hasAttribute('open'),
      resultsOpen: document.querySelector('[data-testid=route-results]')?.hasAttribute('open'),
      chance: document.querySelectorAll('[data-testid=chance-it] > ul > li').length,
    };
  });
  check('UX6a', 'Route day: everything above "Then" fits one phone screen, map and results folded, at most 2 PMs shown',
    m.above > 0 && m.above <= 844 && !m.mapOpen && !m.resultsOpen && m.chance <= 2, JSON.stringify(m));
};
