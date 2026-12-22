// SR2: offer the round slot by text. Runs after reminders-due-soon.cjs (file-name order), which sends Rita Renter-Owner's
// landlord record for 9 Oak Lane, SE12 (checked 11 months ago, mobile 07700 900331). With service days on in the demo,
// next year's check is pencilled in on the SE12 round (Tuesday), less than 35 days away – so the daily reminder job
// offers her that day. No reply → one nudge → "Not answered" on the Jobs tab; then OTHER → two choices; 1 → booked.
// The reminder job is called the way Render's cron does it, with the simulator's pretend time in x-sim-now.
const londonLocal = (d) => {
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${f.year}-${f.month}-${f.day}T${f.hour}:${f.minute}`;
};

module.exports = async ({ BASE, g, check, setCaller, setTime, text, textsTo }) => {
  const RITA = '+447700900331';
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const day = 24 * 3600 * 1000;
  // 10am UTC (10 or 11am in London – inside the texting window) n days from now.
  const at = (n) => `${new Date(Date.now() + n * day).toISOString().slice(0, 10)}T10:00:00Z`;
  const cron = async (n) => {
    const res = await fetch(`${BASE}/api/cron/cert-reminders`, { method: 'POST', headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}`, 'x-sim-now': at(n) } });
    return `${res.status} ${await res.text()}`;
  };

  const r0 = await cron(0);
  const offers = (await textsTo(RITA)).filter((x) => /Reply YES to book, or OTHER for a different day/.test(x));
  check('SR1', 'Round offer: the daily reminder job texts the landlord the round day and a 2-hour window, once',
    offers.length === 1 && /gas safety check is due\. Gary's in Lee on [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} – can he come \d{1,2}(am|pm)?–\d{1,2}(am|pm)\?/.test(offers[0]),
    `${r0} | ${(offers[0] ?? '').replace(/\s+/g, ' ').slice(0, 220)}`);

  await cron(4);
  await cron(8);
  const nudges = (await textsTo(RITA)).filter((x) => /just checking/.test(x));
  await g.goto(`${BASE}/inbox/jobs`);
  await (async () => { const s = g.getByTestId('to-sort'); if (await s.count() && (await s.getAttribute('open')) === null) await s.locator(':scope > summary').click(); })(); // AP2: one "Still to sort" row
  const list = g.getByTestId('not-answered');
  const shown = await wait(list);
  if (shown) await list.locator(':scope > summary').click(); // folded under "Still to sort"
  const words = shown ? await list.innerText() : '';
  const call = shown ? await list.locator('li', { hasText: 'Rita Renter-Owner' }).getByRole('link', { name: 'Call' }).getAttribute('href').catch(() => null) : null;
  check('SR4', 'Round offer: no reply → one nudge, then "Not answered – give them a ring" on Jobs with a Call button and the day offered',
    nudges.length === 1 && /Not answered/.test(words) && /give them a ring/.test(words) && /Rita Renter-Owner/.test(words) && /offered [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}/i.test(words) && /^tel:/.test(call ?? ''),
    JSON.stringify({ nudges: nudges.length, call, words: words.replace(/\s+/g, ' ').slice(0, 160) }));

  await setTime(londonLocal(new Date()));
  await setCaller('07700 900331');
  await text('Other');
  const choices = (await textsTo(RITA)).filter((x) => /Reply 1 or 2, or CALL/.test(x));
  check('SR2', 'Round offer: OTHER → two other round days to choose from', choices.length === 1 && /1\) [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} .* or 2\) [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}/.test(choices[0]),
    (choices[0] ?? '').replace(/\s+/g, ' ').slice(0, 200));

  const first = /1\) ([A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2})/.exec(choices[0] ?? '')?.[1] ?? '?';
  await text('1');
  const booked = (await textsTo(RITA)).filter((x) => /you're booked for/.test(x));
  // N4: the booked visit shows on its day page (the Diary card only covers two weeks).
  const y = new Date().getUTCFullYear();
  const iso = [y, y + 1].map((yy) => new Date(`${first} ${yy} 12:00 UTC`)).find((d) => !Number.isNaN(d.getTime()) && d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '') === first && d.getTime() > Date.now() - 86400000);
  await g.goto(`${BASE}/inbox/jobs/day/${iso ? iso.toISOString().slice(0, 10) : 'x'}`);
  const jobs = await g.locator('main').innerText().catch(() => '');
  await g.goto(`${BASE}/inbox/jobs`);
  const stillPencilled = await g.getByTestId('pencilled-job').filter({ hasText: 'Rita Renter-Owner' }).count();
  check('SR3', 'Round offer: reply 1 → "you\'re booked" text for that day, and the visit is booked on that day',
    booked.length === 1 && booked[0].includes(first) && /Rita Renter-Owner/.test(jobs) && stillPencilled === 0,
    JSON.stringify({ first, booked: (booked[0] ?? '').replace(/\s+/g, ' ').slice(0, 120), stillPencilled }));
};
