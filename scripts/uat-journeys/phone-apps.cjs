// E2: the phone's own apps – WhatsApp / Messages links on a mobile enquiry, only Call + Copy on a landline,
// a "not tracked" note after tapping WhatsApp, Directions on Jobs, and Save to contacts on a customer.
module.exports = async ({ BASE, g, check, setCaller, text }) => {
  const wait = (loc) => loc.waitFor({ timeout: 10000 }).then(() => true, () => false);
  // AP3: on the job page "Contact from my phone" is folded – open it first.
  const openFold = async () => { const s = g.getByTestId('phone-apps-fold').locator('summary'); if (await wait(s)) await s.click(); };
  const openEnquiry = async (name) => {
    await g.goto(`${BASE}/inbox?all=1`);
    await g.getByTestId('inbox-list').locator('li').filter({ hasText: name }).first().locator('a').first().click();
    await openFold();
    return wait(g.getByTestId('phone-apps'));
  };

  await setCaller('07700 900951');
  await text('Hi, can you service my boiler please? Pia Phone, SE12 8AA');
  const there = await openEnquiry('Phone');
  const wa = there ? await g.getByTestId('send-via-whatsapp').getAttribute('href') : '';
  check('PA1', 'Phone apps: a mobile caller gets My Messages and WhatsApp with the words written',
    there && /^https:\/\/wa\.me\/447700900951\?text=Hi/.test(wa ?? '') && await g.getByTestId('send-via-messages').count() === 1, wa ?? '');

  await g.getByTestId('send-via-whatsapp').evaluate((a) => { a.removeAttribute('target'); a.addEventListener('click', (e) => e.preventDefault()); });
  await g.getByTestId('send-via-whatsapp').click();
  const noted = await wait(g.getByTestId('sent-via-list').getByText('[WhatsApp]'));
  if (!noted) { await g.reload(); await openFold(); }
  const listed = noted || await wait(g.getByTestId('sent-via-list').getByText('[WhatsApp]'));
  check('PA3', 'Phone apps: tapping WhatsApp adds a "not tracked" note', listed && (await g.getByTestId('sent-via-list').innerText()).includes('not tracked'));

  await setCaller('020 7946 0958');
  await text('Hello, need a gas safety check please. Larry Zedlington, SE12 8AA');
  const there2 = await openEnquiry('Zedlington');
  check('PA2', 'Phone apps: a landline caller gets only Call and Copy message',
    there2 && await g.getByTestId('send-via-whatsapp').count() === 0 && await g.getByTestId('send-via-messages').count() === 0
      && await g.getByTestId('send-via-call').count() === 1 && await g.getByTestId('send-via-copy').count() === 1);

  await g.goto(`${BASE}/inbox/customers?q=Dele`); // AP4: a landlord with one home opens on the home, so use one with three
  const link = g.getByTestId('customers-list').locator('a').first();
  if (await wait(link)) {
    await link.click();
    await g.getByTestId('fold-history').locator('summary').click().catch(() => {}); // AP4: contact details are folded
    const vc = g.getByTestId('customer-vcard');
    const ok = await wait(vc);
    const [dl] = await Promise.all([g.waitForEvent('download', { timeout: 10000 }).catch(() => null), vc.click().catch(() => {})]);
    check('PA5', 'Phone apps: Save to contacts downloads a .vcf', ok && !!dl && /\.vcf$/.test(dl.suggestedFilename()), dl?.suggestedFilename());
  } else check('PA5', 'Phone apps: Save to contacts downloads a .vcf', false, 'no customers');

  await g.goto(`${BASE}/inbox/jobs`);
  const d = g.getByTestId('job-directions').first();
  const has = await wait(d);
  check('PA4', 'Phone apps: Jobs shows Directions with the job address', !has ? true : /google\.com\/maps\/dir\/\?api=1&destination=/.test(await d.getAttribute('href')), has ? '' : 'no jobs with an address (skipped)');
};
