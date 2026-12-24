// AP1: the look – the phone's own font for body text, a light header on the background, a translucent fixed tab bar.
module.exports = async ({ BASE, g, check }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  const look = () => g.evaluate(() => {
    const header = document.querySelector('main header');
    const nav = document.querySelector('nav[aria-label="Main"]');
    const font = header ? getComputedStyle(header).fontFamily : '';
    const ns = nav ? getComputedStyle(nav) : null;
    const bg = ns ? ns.backgroundColor : '';
    // Browsers report the colour as rgba(r, g, b, a) or oklab(l a b / alpha); either way find the alpha.
    const alpha = (/\/\s*([\d.]+)\s*\)/.exec(bg) || /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(bg))?.[1];
    const blur = ns ? (ns.backdropFilter || ns.webkitBackdropFilter || '') : '';
    const headerBg = header ? getComputedStyle(header).backgroundColor : '';
    return {
      font,
      barlow: /barlow/i.test(font),
      fixed: ns?.position === 'fixed',
      translucent: alpha !== undefined && Number(alpha) < 1 && /blur/.test(blur),
      bg, blur, headerBg,
      // Not a dark slab: the header has no background of its own (the page's soft grey shows through).
      lightHeader: headerBg === 'rgba(0, 0, 0, 0)' || headerBg === 'transparent',
      current: nav?.querySelector('[aria-current="page"]')?.textContent?.replace(/\d+/g, '').trim() ?? '',
      bodySize: getComputedStyle(document.querySelector('main')).fontSize,
    };
  });
  const ok = (m, tab) => !!m.font && !m.barlow && m.fixed && m.translucent && m.lightHeader && m.current === tab && m.bodySize === '17px';

  await g.goto(`${BASE}/inbox`);
  const inbox = await look();
  check('AP1a', 'Look: Callers has the phone’s own font, a light header, a fixed translucent tab bar with Callers current', ok(inbox, 'Callers'), JSON.stringify(inbox));

  await g.goto(`${BASE}/inbox/jobs`);
  const diary = await look();
  check('AP1b', 'Look: Diary has the phone’s own font, a light header, a fixed translucent tab bar with Diary current', ok(diary, 'Diary'), JSON.stringify(diary));

  await g.goto(`${BASE}/inbox/customers`);
  const first = await g.locator('main a[href^="/inbox/customers/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => /^\/inbox\/customers\/(?!new)[^/?]+$/.test(h)));
  if (first) await g.goto(`${BASE}${first}`);
  const cust = await look();
  check('AP1c', 'Look: a customer page has the phone’s own font, a light header, a fixed translucent tab bar with Paperwork current (customers live there now)', !!first && ok(cust, 'Paperwork'), JSON.stringify({ first, ...cust }));
};
