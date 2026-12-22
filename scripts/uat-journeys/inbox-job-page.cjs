// AP3: the Inbox as groups with counts, and the job page as who/what/where + one big button, inside its height budget.
// Smart default: a caller who names a day ("Thursday") gets Book it opened on that day. Smile: "We've texted Tess" after booking.
// Uses its own caller 07700 900937 (Tess Ridley).
module.exports = async ({ BASE, sim, g, check, setCaller, setTime, text }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  const screens = () => g.evaluate(() => document.body.scrollHeight / 844);
  await g.setViewportSize({ width: 390, height: 844 });

  // Inbox: each group's heading carries its count and sticks; rows keep the coloured pipe on the left.
  await g.goto(`${BASE}/inbox`);
  await g.getByTestId('inbox-list').waitFor({ timeout: 10000 });
  const inbox = await g.evaluate(() => {
    const groups = [...document.querySelectorAll('[data-testid="inbox-list"] [data-testid^="group-"]')];
    return {
      headings: groups.map((s) => s.querySelector('h2')?.textContent ?? ''),
      sticky: groups.every((s) => getComputedStyle(s.querySelector('h2')).position === 'sticky'),
      piped: [...document.querySelectorAll('[data-testid="group-urgent"] li a')].every((a) => a.firstElementChild?.getAttribute('aria-hidden') === 'true' && a.firstElementChild.getBoundingClientRect().width > 0),
    };
  });
  check('AP3a', 'Inbox: groups have their count in the heading, headings stick, urgent rows keep the coloured pipe',
    inbox.headings.length > 0 && inbox.headings.every((h) => /· \d+$/.test(h.trim())) && inbox.sticky && inbox.piped, JSON.stringify(inbox));

  // A caller who names a day. Texts are stamped with the simulator's clock, so set it to now (and put it back after).
  const before = await sim.locator('input[type=datetime-local]').inputValue().catch(() => '');
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  await setTime(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`);
  await setCaller('07700 900937');
  await text("Hi it's Tess Ridley, the radiator in my back bedroom is stone cold, could you come on Thursday? 9 Lee Road SE12 8AA");
  if (before) await setTime(before);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  const today = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  const thursday = new Date(today.getTime() + ((((4 - wd + 6) % 7) + 1) * 86400000)).toISOString().slice(0, 10);

  await g.goto(`${BASE}/inbox?all=1`);
  await g.getByTestId('inbox-list').locator('li').filter({ hasText: 'Ridley' }).first().locator('a').first().click();
  await g.getByTestId('job-flow').waitFor({ timeout: 10000 });
  const job = {
    h1: (await g.locator('h1').first().innerText()).trim(),
    call: await g.getByTestId('action-dock').getByRole('button', { name: /^Call / }).count(),
    book: await g.getByTestId('book-it').getAttribute('href').catch(() => null),
    screens: await screens(),
  };
  check('AP3b', 'Job page: who, what and where on top, Call back as the big button, and no more than 1.5 screens before any fold is opened',
    /Tess/.test(job.h1) && job.call === 1 && job.screens <= 1.5, JSON.stringify(job));
  check('AP3c', 'Smart default: "could you come on Thursday?" opens Book it on that Thursday', !!job.book && job.book.endsWith(`/book?pick=${thursday}`), `${job.book} (want ${thursday})`);

  await g.getByTestId('book-it').click();
  await g.getByText('Which day?').waitFor({ timeout: 10000 });
  const picked = await g.locator(`input[name=date][value="${thursday}"]`).isChecked().catch(() => false);
  await g.getByText('Morning 8–12').click();
  await g.getByRole('button', { name: /Confirm booking/ }).click();
  const booked = await wait(g.getByTestId('booking-box'));
  const box = booked ? await g.getByTestId('booking-box').innerText() : '';
  const bookedScreens = await screens();
  check('AP3d', 'Book it lands on Thursday ticked; after booking a green "We’ve texted Tess" and the booked page stays within 1.5 screens',
    picked && /Booked(:| for) .*✓/.test(box) && /We’ve texted Tess/.test(box) && bookedScreens <= 1.5, JSON.stringify({ picked, box: box.slice(0, 120), bookedScreens }));
};
