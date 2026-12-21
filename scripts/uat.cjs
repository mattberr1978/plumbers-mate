// Demo user-acceptance run: every customer, Gary and admin journey against a running app.
// Usage: UAT_URL=https://plumbers-mate.onrender.com ADMIN_PASSWORD=... node scripts/uat.cjs  (run on a freshly reset demo)
const { chromium } = require('playwright');
const BASE = process.env.UAT_URL || 'http://localhost:3000';
const results = [];
const check = (id, name, ok, detail = '') => { results.push({ id, name, ok, detail }); };

(async () => { try {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const adminCtx = await b.newContext({ httpCredentials: { username: 'matt', password: process.env.ADMIN_PASSWORD || 'admin' }, permissions: ['microphone'], viewport: { width: 1280, height: 900 } });
  const sim = await adminCtx.newPage();
  const errors = []; sim.on('pageerror', e => errors.push(e.message.slice(0, 120)));
  await sim.goto(`${BASE}/admin/sim`);
  await sim.getByLabel('Engineer').selectOption({ label: 'Gary Gas (+447700900100)' });

  const outbox = async () => sim.getByTestId('outbox').innerText();
  const textsTo = async (num) => { await sim.waitForTimeout(2600); const o = await outbox(); return o.split(/💬 SMS/).filter(x => x.includes(`→ ${num}`)); };
  const setCaller = async (n) => { await sim.getByPlaceholder('…or type any number').fill(n); };
  const setTime = async (v) => { await sim.locator('input[type=datetime-local]').fill(v); };
  const callLog = () => sim.getByTestId('call-log').innerText();
  const press = async (d) => { const btn = sim.getByRole('button', { name: d, exact: true }); if (!(await btn.waitFor({ timeout: 8000 }).then(() => true, () => false))) { throw new Error('keypad missing; log: ' + (await callLog()).slice(-300)); } await btn.click(); };
  const say = async (words) => { await sim.getByLabel('What the caller says').fill(words); await sim.getByRole('button', { name: 'Leave message' }).click(); await sim.getByText(/Goodbye/).last().waitFor({ timeout: 15000 }); };
  const call = async () => { await sim.getByRole('button', { name: '📞 Call' }).click(); await sim.waitForTimeout(1200); };
  const hang = async () => { await sim.getByRole('button', { name: 'Hang up' }).click(); await sim.waitForTimeout(1200); };
  const text = async (body) => { await sim.getByLabel('Inbound SMS').fill(body); await sim.getByRole('button', { name: /Send text from/ }).click(); await sim.waitForTimeout(1500); };

  // ---------- TEXTING ----------
  await setTime('2026-12-02T10:00');
  await setCaller('07700 900701');
  await text('Hi, can Gary service my boiler? SE13 5AB');
  let t = await textsTo('+447700900701');
  check('T1', 'New customer texts → instant reply', t.some(x => x.includes('Thanks, Gary Gas has your details') && x.includes('after 3pm today')), t.join(' | ').slice(0, 160));

  await setCaller('07700 900702');
  await call(); await press('3'); await say('Hi it is Sam, leaking tap in the kitchen');
  t = await textsTo('+447700900702');
  check('T2a', 'Voicemail with no postcode → asks for postcode by text', t.some(x => x.includes('reply with your postcode')), `${t.length} texts`);
  const before = t.length;
  await text('SE3 7AA');
  t = await textsTo('+447700900702');
  check('T2b', 'Customer replies with postcode → no extra reply text (enquiry updated)', t.length === before, `${t.length} vs ${before}`);

  await setCaller('07700 900701');
  await text('Also the radiator in the hall is cold');
  t = await textsTo('+447700900701');
  check('T4', 'Second text within 24h → no second acknowledgement', t.filter(x => x.includes('Thanks, Gary Gas has your details')).length === 1, `${t.length} texts`);

  await setCaller('07700 900703');
  await text('Need a boiler service SE9 4AB');
  await text('STOP');
  t = await textsTo('+447700900703');
  const afterStop = t.length;

  // ---------- CALLS ----------
  await setCaller('07700 900704');
  await call();
  check('C0', 'Call → short greeting, gas emergency line, 3 options', (await callLog()).includes('0800 111 999') && (await callLog()).includes('or 3 for a new boiler or anything else'));
  await press('1'); await say('Mrs Patel SE9 4AB no heating since this morning');
  t = await textsTo('+447700900704');
  const gary = await textsTo('+447700900200');
  check('C1', 'No heat voicemail → customer text, and NO interrupting text to Gary', t.some(x => x.includes('after 3pm today')) && !gary.some(x => x.includes('URGENT no heat')), '');

  await setCaller('07700 900705');
  await call(); await press('3'); await say("Hi it's Tom Reed, SE3 7AA, new combi please");
  t = await textsTo('+447700900705');
  check('C2c', 'Boiler quote caller gets ONE text (thanks + photo link together)', t.length === 1, `${t.length} texts`);
  const linkTxt = t.find(x => x.includes('/i/')) || '';
  const link = (linkTxt.match(/https?:\/\/\S+\/i\/[\w-]+/) || [])[0];
  check('C2a', 'Boiler quote voicemail → photo link text', !!link, link || 'no link');
  check('C2b', 'Photo link points at the live site (not localhost:3000)', !!link && link.startsWith(BASE), link || '');

  await setCaller('07700 900706');
  await call(); await hang();
  t = await textsTo('+447700900706');
  check('C3', 'Hang up straight away → "Sorry we missed you" text', t.some(x => x.includes('Sorry we missed you')), '');

  await setCaller('07700 900707');
  await call(); await sim.getByRole('button', { name: 'Press nothing' }).click(); await sim.waitForTimeout(800);
  const replay = (await callLog()).split('Thanks for calling').length - 1;
  await sim.getByRole('button', { name: 'Press nothing' }).click(); await sim.waitForTimeout(800);
  check('C4', 'Press nothing → menu repeats once then voicemail', replay === 2 && (await sim.getByLabel('What the caller says').count()) === 1, `menu played ${replay}x`);
  await say('Just a general question about a quote');

  await setTime('2026-12-02T16:00');
  await setCaller('07700 900708');
  await call();
  check('C5a', '4pm call rings Gary first', (await callLog()).includes('Ringing Gary'));
  await sim.getByRole('button', { name: 'Gary accepts' }).click(); await sim.waitForTimeout(1200);
  check('C5b', 'Gary accepts → live call (screening prompt heard)', (await callLog()).includes('press any key to take it') && (await callLog()).includes('Connected'));
  await hang();
  t = await textsTo('+447700900708');
  check('C5c', 'Answered live call → no text, nothing in inbox', t.length === 0, `${t.length} texts`);
  await setCaller('07700 900709');
  await call(); await sim.getByRole('button', { name: 'Gary ignores' }).click(); await sim.waitForTimeout(1200);
  check('C5d', 'Gary ignores → caller gets the menu', (await callLog()).includes('Press 1 for no heating or a leak'));
  await press('2'); await say('Landlord certificate needed SE12 9QR');

  await setTime('2026-12-04T19:30');
  await setCaller('07700 900710');
  await call(); await press('2'); await say('Service please SE6 2AA');
  t = await textsTo('+447700900710');
  check('C6', 'Friday 7:30pm (after hours) → "Monday after 3pm"', t.some(x => x.includes('on Monday after 3pm')), '');

  await setTime('2026-12-02T10:00');
  await sim.getByPlaceholder('…or type any number').fill('');
  await sim.getByLabel('Caller').selectOption('+442083181234');
  await call(); await press('3'); await say('Dripping tap SE6 2AA');
  t = await textsTo('+442083181234');
  check('C7', 'Landline caller → enquiry but no text', t.length === 0);
  await sim.getByLabel('Caller').selectOption('anonymous');
  await call(); await hang();
  t = await textsTo('anonymous');
  check('C8', 'Withheld caller hangs up → no text, no error', t.length === 0 && !(await sim.getByText('Something went wrong').count()));

  // ---------- VOICE MODE (fake mic) ----------
  await sim.getByLabel('Caller').selectOption('+447700900556');
  await sim.getByLabel(/Voice mode/).check();
  await call(); await sim.locator('body').click({ position: { x: 2, y: 2 } }); await sim.keyboard.press('1');
  const rec = await sim.getByText('Recording – speak your message now').waitFor({ timeout: 30000 }).then(() => true, () => false);
  if (rec) { await sim.waitForTimeout(2000); await sim.getByLabel('What the browser heard').fill('Voice test SE9 4AB no heating'); await sim.getByRole('button', { name: 'Finish message' }).click(); await sim.getByText(/Goodbye/).last().waitFor({ timeout: 20000 }).catch(() => {}); }
  t = await textsTo('+447700900556');
  check('V1', 'Voice mode: keyboard keypad, mic recording, voicemail saved + text sent', rec && t.some(x => x.includes('after 3pm today')), rec ? '' : 'recording never started');
  await sim.getByLabel(/Voice mode/).uncheck();

  // ---------- INSTALL LINK ----------
  const phone = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  if (link) {
    await phone.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
    await phone.getByLabel('Type of property').selectOption('house');
    await phone.getByLabel('Bedrooms').fill('3'); await phone.getByLabel('Bathrooms').fill('1');
    await phone.getByLabel('Current boiler').selectOption('combi'); await phone.getByLabel('When do you need it?').selectOption('within_month');
    await phone.locator('input[type=file]').first().setInputFiles(require('path').join(__dirname, 'uat-boiler.png'));
    await phone.getByRole('button', { name: /Send to Gary/ }).click();
    check('S1', 'Customer opens photo link and sends boiler details + photo', await phone.getByText('Thanks – Gary has your details.').waitFor({ timeout: 15000 }).then(() => true, () => false));
  }

  // ---------- WEBSITE ----------
  await phone.goto(`${BASE}/site/gary-gas`);
  await phone.getByRole('button', { name: 'Send to Gary' }).click();
  check('W1', 'Website form: empty submit shows errors', await phone.getByText('Please tell us your name').waitFor({ timeout: 8000 }).then(() => true, () => false));
  await phone.locator('input[name=name]').fill('Priya Shah'); await phone.locator('input[name=phone]').fill('07700 900711');
  await phone.locator('input[name=postcode]').fill('se13 5ab'); await phone.locator('select[name=jobType]').selectOption('service_cert');
  await phone.getByRole('button', { name: 'Send to Gary' }).click();
  const sent = await phone.getByText('Thanks – Gary has your details.').waitFor({ timeout: 10000 }).then(() => true, () => false);
  t = await textsTo('+447700900711');
  check('W2', 'Website enquiry → confirmation on page + text to customer', sent && t.length === 1, `${t.length} texts`);
  const webCall = await adminCtx.newPage();
  await webCall.goto(`${BASE}/site/gary-gas`);
  await webCall.getByRole('link', { name: /Call 07700 900100/ }).first().click();
  check('W3', 'Website Call button → simulator with Gary selected', /admin\/sim\?engineer=gary-gas/.test(webCall.url()) && (await webCall.getByText('You tapped Call on Gary Gas’s website').count()) === 1);

  // ---------- INBOX ----------
  const g = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await g.goto(`${BASE}/login`);
  await g.getByRole('button', { name: 'Open Gary Gas’s inbox' }).click();
  await g.waitForURL(/\/inbox/).catch(() => {});
  await g.goto(`${BASE}/inbox?all=1`); // N2: To call back shows 5 until Show all
  const listed = await g.getByTestId('inbox-list').waitFor({ timeout: 10000 }).then(() => true, () => false);
  const listText = listed ? await g.getByTestId('inbox-list').innerText() : '';
  check('I1', 'Demo login → inbox lists enquiries', listed && listText.includes('SE3 Blackheath'), '');
  check('I2', 'Postcode reply updated the tap enquiry (Sam, SE3 Blackheath, 14 min)', /14\s*min[\s\S]{0,200}Sam[\s\S]{0,80}SE3 Blackheath/.test(listText));
  // The demo data has its own Tom Reed too, so open the one this run made: it's the one with the customer's photo.
  const toms = g.getByTestId('inbox-list').locator('a', { hasText: 'Tom Reed' });
  for (let i = 0, n = await toms.count(); i < n; i++) {
    await toms.nth(i).click();
    await g.getByText('Boiler details').waitFor({ timeout: 5000 }).catch(() => {});
    if ((await g.locator('img[alt="Customer photo"]').count()) > 0) break;
    await g.goto(`${BASE}/inbox?all=1`);
    await g.getByTestId('inbox-list').waitFor({ timeout: 10000 });
  }
  check('I3', 'Boiler enquiry shows boiler details + photo', (await g.getByText('combi', { exact: true }).count()) > 0 && (await g.locator('img[alt="Customer photo"]').count()) === 1);
  await g.getByRole('button', { name: /Call Tom Reed/ }).click();
  check('I4', 'Call back → "answer your phone, we’ll put you through"', await g.getByRole('status').waitFor({ timeout: 8000 }).then(() => true, () => false));
  await sim.waitForTimeout(2500);
  const bridge = sim.getByRole('button', { name: 'Answer as Gary' }).first();
  await bridge.click(); await sim.waitForTimeout(1200);
  check('I5', 'Answer as Gary → connects to customer from business number', (await sim.locator('p.text-slate-600').allInnerTexts()).some(x => x.includes('now connecting to +447700900705')));
  // A new enquiry has no Done: Book it → Confirm booking, then the diary is one tap away; Job complete is on the booked job.
  check('I6a', 'New enquiry: Book it, no Done', (await g.getByTestId('book-it').count()) === 1 && (await g.getByRole('button', { name: 'Done', exact: true }).count()) === 0);
  await g.getByTestId('book-it').click();
  await g.waitForURL(/\/book/);
  await g.evaluate(() => {
    const pick = (el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); };
    pick(document.querySelectorAll('input[name=date]')[1]);
    pick(document.querySelector('input[name=slot][value=morning]'));
  });
  check('I6b', 'Book page button says Confirm booking', /Confirm booking/.test(await g.getByTestId('confirm-booking').innerText()));
  await g.getByTestId('confirm-booking').click();
  await g.waitForURL(/booked=1/, { timeout: 10000 }).catch(() => {});
  check('I6c', 'After booking: See the day / Back to the diary', (await g.getByTestId('see-day').count()) === 1 && (await g.getByTestId('back-to-diary').count()) === 1);
  await g.getByTestId('job-complete').click();
  await g.getByText('Did you get the job?').waitFor({ timeout: 8000 }).catch(() => {});
  await g.getByRole('button', { name: 'Yes', exact: true }).click(); await g.waitForTimeout(800);
  check('I6', 'Job complete is one tap; "got the job?" is optional', (await g.getByText('Done – got the job').count()) === 1);
  await g.getByTestId('inbox-list').locator('a', { hasText: 'SE9' }).filter({ hasText: 'Boiler service' }).first().click().catch(() => {});
  // decline the STOP'd customer: must not text them
  await g.goto(`${BASE}/inbox?all=1`);
  const stopRow = g.getByTestId('inbox-list').locator('a', { hasText: 'SE9' }).filter({ hasText: /boiler/i }).filter({ hasNotText: 'Patel' });
  if (await stopRow.count()) { await stopRow.first().click(); await g.getByRole('button', { name: 'Not for me' }).first().waitFor({ timeout: 10000 }); await g.getByRole('button', { name: 'Not for me' }).first().click(); await g.waitForURL(/\/inbox$/); }
  t = await textsTo('+447700900703');
  check('T3', 'Customer texted STOP → declining sends them nothing', t.length === afterStop, `${t.length} vs ${afterStop}`);
  // N2: a gas smell only offers Call now and Not for me, so put off the first one that isn't.
  await g.getByTestId('inbox-list').locator('li').filter({ hasNotText: 'Gas smell' }).first().locator('a').click();
  await g.getByRole('button', { name: 'Later' }).click();
  check('I7', 'Later hides it from the inbox', await g.waitForURL(/\/inbox$/, { timeout: 8000 }).then(() => true, () => false));

  // ---------- DIGEST ----------
  await setTime('2026-12-02T15:00');
  await sim.getByRole('button', { name: 'Run 3pm digest now' }).click(); await sim.waitForTimeout(1500);
  const dg = await textsTo('+447700900200');
  check('D1', '3pm digest text to Gary', dg.some(x => /Gary Gas: \d+ new enquir/.test(x)));

  // ---------- WORKING HOURS (real time, because overrides last until tonight) ----------
  await sim.getByLabel('Pretend time (London)').first().selectOption('');
  const realCall = async (n) => { await setCaller(n); await call(); const log = await callLog(); await hang(); return log; };
  await g.goto(`${BASE}/inbox?all=1`);
  const sw = g.getByRole('switch', { name: 'Answerphone' });
  const ringsNow = async (n) => (await realCall(n)).includes('Ringing Gary');
  const ringBefore = await ringsNow('07700 900801');
  await sw.click(); await g.waitForTimeout(1000);
  const after1 = await ringsNow('07700 900802');
  check('H1', 'One Answerphone switch flips whether calls ring Gary', ringBefore !== after1, `before ${ringBefore}, after ${after1}`);
  await g.getByRole('switch', { name: 'Answerphone' }).click(); await g.waitForTimeout(1000);
  check('H2', 'Flipping it back restores his normal hours', (await ringsNow('07700 900804')) === ringBefore);
  await g.goto(`${BASE}/inbox/settings`);
  await g.getByRole('button', { name: 'Weekdays 3pm–7pm, and Saturday 9am–1pm' }).click(); await g.waitForTimeout(800);
  check('H5', 'Ready-made hours: one tap, ticked', (await g.getByRole('button', { name: /Saturday 9am–1pm/ }).innerText()).includes('✓'));
  await g.getByRole('button', { name: 'Weekdays, 3pm–7pm' }).click(); await g.waitForTimeout(800);
  await g.locator('summary', { hasText: 'Going away?' }).click();
  await g.locator('select[name=until]').selectOption({ index: 5 }); await g.getByRole('button', { name: 'I’m away' }).click(); await g.waitForTimeout(1000);
  await setCaller('07700 900803'); await call(); await press('2'); await say('Service please SE13 5AB');
  t = await textsTo('+447700900803');
  check('H3', 'Away → menu says away, text says "(away until then)"', (await callLog()).includes('is away until') && t.some(x => x.includes('(away until then)')), t.join(' | ').slice(0, 120));
  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByRole('button', { name: /I’m back/ }).click(); await g.waitForTimeout(800);
  check('H4', 'Simulator shows Gary’s call status', (await sim.getByTestId('sim-call-status').count()) === 1);

  // ---------- VOICEMAIL READER ----------
  await sim.getByLabel('Pretend time (London)').first().selectOption('2026-12-02T10:00');
  await setCaller('07700 900811'); await call(); await press('1');
  await say("Hi it's Mrs Okoro, 22 Park Road SE13 5AB, my Vaillant boiler has stopped, no heating, my dad is elderly");
  await setCaller('07700 900812'); await call(); await press('3'); await say('I can smell gas near the meter, SE6 2AA');
  const garyTexts = await textsTo('+447700900200');
  await g.goto(`${BASE}/inbox?all=1`);
  const inboxText = await g.getByTestId('inbox-list').innerText();
  check('R1', 'Reader: name, summary and flags show in the inbox', inboxText.includes('Mrs Okoro') && /Vaillant boiler has stopped/i.test(inboxText) && inboxText.includes('Vulnerable'));
  check('R3', 'Inbox rows hide unknowns (no "Postcode ?" / "Not sure yet")', !inboxText.includes('Postcode ?') && !inboxText.includes('Not sure yet'));

  // ---------- BIG JOB ALERT ----------
  await setCaller('07700 900813'); await call(); await press('3'); await say("Hi it's Dave Hart, I'd like a quote for a new combi boiler, 5 Hill Road SE3 7AA, the old one is a back boiler");
  const bigTexts = await textsTo('+447700900200');
  await g.goto(`${BASE}/inbox?all=1`);
  const rowsText = await g.getByTestId('inbox-list').locator('li').allInnerTexts();
  // N2 (Matt, 7 Dec): grouped by what to do first – Urgent (gas smell, then vulnerable, then no heat) above Big jobs.
  const urgentText = await g.getByTestId('group-urgent').locator('li').allInnerTexts().catch(() => []);
  const bigText = await g.getByTestId('group-big').locator('li').allInnerTexts().catch(() => []);
  const gasLast = urgentText.map((t) => /Gas smell/.test(t)).lastIndexOf(true);
  const gasOnTop = gasLast >= 0 && urgentText.slice(0, gasLast + 1).every((t) => /Gas smell/.test(t)) && rowsText.slice(0, gasLast + 1).every((t) => /Gas smell/.test(t));
  check('R2', 'Reader: gas smell → GAS SMELL text + badge, top of Urgent; vulnerable under Urgent; big job → BIG JOB text, badge, under Big jobs', garyTexts.some((x) => x.includes('GAS SMELL')) && inboxText.includes('Gas smell') && bigTexts.some((x) => /BIG JOB: new combi quote, SE3 Blackheath/.test(x)) && bigText.some((t) => /Hart/.test(t) && /Big job/.test(t)) && urgentText.some((t) => /Vulnerable/.test(t)) && gasOnTop, JSON.stringify({ urgent: urgentText.length, big: bigText.length, texts: bigTexts.length }));

  // ---------- EXTRA JOURNEYS (one file per feature in scripts/uat-journeys/, so parallel builders don't clash) ----------
  const extraDir = require('node:path').join(__dirname, 'uat-journeys');
  const extras = require('node:fs').existsSync(extraDir) ? require('node:fs').readdirSync(extraDir).filter((f) => f.endsWith('.cjs')).sort() : [];
  for (const f of extras) {
    // One journey crashing is recorded as a failure, and the rest still run.
    try {
      await require(require('node:path').join(extraDir, f))({ BASE, b, sim, g, check, outbox, textsTo, setCaller, setTime, call, press, say, hang, text });
    } catch (e) {
      check(f.replace(/\.cjs$/, ''), `Journey ${f} stopped with an error`, false, e.message.split('\n')[0]);
    }
  }

  check('X', 'No browser errors on the simulator page', errors.length === 0, errors.join(' | '));
  console.log(results.map(r => `${r.ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}${r.ok || !r.detail ? '' : `  [${r.detail}]`}`).join('\n'));
  console.log(`\n${results.filter(r => r.ok).length}/${results.length} passed`);
  await b.close();
} catch (e) { console.log('ABORTED:', e.message.split('\n')[0]); console.log(results.map(r => `${r.ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}${r.ok || !r.detail ? '' : `  [${r.detail}]`}`).join('\n')); process.exit(1); } })();
