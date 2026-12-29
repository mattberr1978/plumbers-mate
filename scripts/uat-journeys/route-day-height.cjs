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
      // A list from an earlier day adds "Start this list again today" on top – that's wanted, so it doesn't count.
      again: Math.round(document.querySelector('[data-testid=route-again]')?.getBoundingClientRect().height ?? 0)
        // Running late adds a warning line on top – also wanted, so it doesn't count either.
        + Math.round(document.querySelector('[data-testid=late-note]')?.getBoundingClientRect().height ?? 0),
      parts: [...document.querySelector('main').children].map((e) => `${e.getAttribute('data-testid') || e.tagName}:${Math.round(e.getBoundingClientRect().height)}`).join(','),
    };
  });
  check('UX6a', 'Route day: everything above "Then" fits one phone screen, map and results folded, at most 2 PMs shown',
    m.above > 0 && m.above - m.again <= 844 && !m.mapOpen && !m.resultsOpen && m.chance <= 2, JSON.stringify(m));
};
