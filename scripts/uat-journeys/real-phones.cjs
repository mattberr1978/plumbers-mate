// T1: real phones are live-copy only. The demo must carry on as before: no real dial codes, and the missed-call rules hold.
module.exports = async ({ BASE, g, check, setCaller, setTime, call, hang, text, textsTo }) => {
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${BASE}/inbox/more`);
  await g.getByRole('heading', { name: 'More', exact: true }).waitFor({ timeout: 10000 });
  const row = await g.getByRole('link', { name: /My calls/ }).count();
  const res = await g.goto(`${BASE}/inbox/settings/calls`);
  const codes = await g.locator('a[href^="tel:*"], a[href^="tel:%"]').count();
  check('RP1', 'Demo: no "My calls" and no divert codes anyone could dial by mistake', row === 0 && res.status() === 404 && codes === 0, `rows ${row}, status ${res.status()}, codes ${codes}`);

  await setTime('2026-12-02T10:00');
  await setCaller('07700 900985');
  await call(); await hang();
  await call(); await hang();
  let t = await textsTo('+447700900985');
  check('RP2', 'Hang up twice without a message → one "Sorry we missed you" text', t.length === 1 && /Sorry we missed you/.test(t[0]), `${t.length} texts`);

  await setCaller('020 7946 0961');
  await call(); await hang();
  t = await textsTo('+442079460961');
  check('RP3', 'A landline that hangs up gets no text', t.length === 0, `${t.length} texts`);

  await setCaller('07700 900986');
  await text('STOP');
  await call(); await hang();
  t = await textsTo('+447700900986');
  check('RP4', 'Someone who texted STOP gets no missed-call text', t.length === 0, `${t.length} texts`);
};
