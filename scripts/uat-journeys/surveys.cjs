// L3 Surveys and works orders in: paste a (fictional) letting agent's works order, check it, make the job, tick a
// material off, send the parts list (the test browser can't share, so the list shows with Copy / Text / Email), and the
// same order pasted again warns "Already a job". Then a document holding two orders.
const fs = require('node:fs');
const PDFDocument = require('pdfkit');
const path = require('node:path');

module.exports = async ({ BASE, g, check }) => {
  const wait = (loc, timeout = 10000) => loc.waitFor({ timeout }).then(() => true, () => false);
  const demo = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'demo-surveys', f), 'utf8');
  const paste = async (text) => {
    await g.goto(`${BASE}/inbox/surveys`);
    await g.getByRole('heading', { name: 'Surveys and works orders' }).waitFor({ timeout: 10000 });
    await g.getByLabel('Or paste the text').fill(text);
    await g.getByRole('button', { name: 'Read it' }).click();
    return wait(g.getByRole('heading', { name: 'Check the works order' }));
  };

  // Paperwork has the new row, and New job links to it.
  await g.goto(`${BASE}/inbox/paperwork`);
  const row = await wait(g.getByRole('link', { name: /Surveys and works orders/ }));
  await g.goto(`${BASE}/inbox/jobs/new`);
  const fromNewJob = await wait(g.getByTestId('from-survey'));

  // SV1: paste the Lewisham Lettings order → the review screen has it read.
  const reviewed = await paste(demo('lewisham-lettings-order.txt'));
  const card = g.getByTestId('survey-order').first();
  const ref = reviewed ? await card.locator('[name=orderRef]').inputValue() : '';
  const works = reviewed ? (await card.locator('[name=works]').inputValue()).split('\n').filter(Boolean) : [];
  const mats = reviewed ? await card.locator('[name=materials]').inputValue() : '';
  const pc = reviewed ? await card.locator('[name=postcode]').inputValue() : '';
  check('SV1', 'Surveys: pasting a works order shows it read for checking – order LL-20418, 3 works, the pump (row on Paperwork, link on New job)',
    row && fromNewJob && ref === 'LL-20418' && works.length === 3 && /1 x Grundfos UPS2 pump \(UPS2-15-60\)/.test(mats) && pc === 'SE13 5AB',
    `${ref} · ${works.length} works · ${pc}`);

  // SV2: Create job → the job has the order chip, works and materials.
  await card.getByRole('button', { name: 'Create job' }).click();
  const chip = await wait(g.getByTestId('order-chip'));
  const chipText = chip ? await g.getByTestId('order-chip').innerText() : '';
  const workItems = chip ? await g.getByTestId('works-list').locator('li').count() : 0;
  const matText = chip ? await g.getByTestId('materials-list').innerText() : '';
  const page = await g.locator('main').innerText().catch(() => '');
  const priority = chip ? await g.getByTestId('order-priority').innerText().catch(() => '') : '';
  check('SV2', 'Surveys: Create job → the job shows "Order LL-20418", Urgent, the works, the materials and the tenant to ring',
    chipText === 'Order LL-20418' && priority === 'Urgent' && workItems === 3 && /Grundfos UPS2 pump/.test(matText) && /Tenant:.*Ms Jo Adeyemi/.test(page) && /Lewisham Lettings Ltd/.test(page),
    `${chipText} · ${workItems} works`);

  // SV3: tick the pump off (saves on tap), then Send parts list.
  const pump = g.getByTestId('materials-list').getByRole('checkbox').first();
  await pump.click();
  const ticked = await g.waitForFunction(() => document.querySelector('[data-testid=materials-list] [role=checkbox]')?.getAttribute('aria-checked') === 'true', null, { timeout: 10000 }).then(() => true, () => false);
  await g.getByTestId('send-parts-list').click();
  const shown = await wait(g.getByTestId('parts-list-text'));
  const list = shown ? await g.getByTestId('parts-list-text').innerText() : '';
  check('SV3', 'Surveys: ticking a material saves it; Send parts list has the pump line, the order and address, and never the tenant',
    ticked && /^Parts for LL-20418 – Flat 2, 14 Elm Road, London, SE13 5AB:/.test(list) && list.includes('1 x Grundfos UPS2 pump (UPS2-15-60)') && /Thanks, Gary/.test(list) && !/900418|Adeyemi/.test(list),
    list.split('\n')[0]);

  // SV4: the same order pasted again warns, with a link to the job.
  await paste(demo('lewisham-lettings-order.txt'));
  const warned = await wait(g.getByTestId('duplicate-warning'));
  const warning = warned ? await g.getByTestId('duplicate-warning').innerText() : '';
  await g.getByTestId('survey-order').first().getByRole('button', { name: 'Create job' }).click();
  const stopped = await wait(g.getByRole('alert').filter({ hasText: 'Already a job: LL-20418' }));
  check('SV4', 'Surveys: pasting the same order again warns "Already a job: LL-20418 at …" and won\'t make a duplicate unless ticked',
    /Already a job: LL-20418 at Flat 2, 14 Elm Road/.test(warning) && stopped, warning.split('\n')[0]);
  await g.getByRole('button', { name: /Not needed/ }).click().catch(() => {});

  // SV6: upload a PDF of the Riverside Homes survey (made here, like an agent's emailed PDF) → read from its text.
  const pdf = await new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4' });
    const parts = [];
    doc.on('data', (c) => parts.push(c));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    for (const line of demo('riverside-homes-survey.txt').split('\n')) doc.text(line || ' ');
    doc.end();
  });
  await g.goto(`${BASE}/inbox/surveys`);
  await g.getByRole('heading', { name: 'Surveys and works orders' }).waitFor({ timeout: 10000 });
  await g.locator('input[name=pdf]').setInputFiles({ name: 'riverside-survey.pdf', mimeType: 'application/pdf', buffer: pdf });
  await g.getByRole('button', { name: 'Read it' }).click();
  const pdfRead = await wait(g.getByRole('heading', { name: 'Check the works order' }));
  const pdfRef = pdfRead ? await g.getByTestId('survey-order').first().locator('[name=orderRef]').inputValue() : '';
  const pdfLink = pdfRead ? await g.getByTestId('survey-files').getByRole('link', { name: 'Open the PDF' }).getAttribute('href') : null;
  const opened = pdfLink ? await g.request.get(`${BASE}${pdfLink}`) : null;
  check('SV6', 'Surveys: uploading a PDF works order reads it (order RH-7731) and Gary can open the PDF again',
    pdfRef === 'RH-7731' && opened?.status() === 200 && /pdf/.test(opened.headers()['content-type'] || ''), `${pdfRef} · ${opened?.status()}`);
  await g.getByRole('button', { name: /Not needed/ }).click().catch(() => {});

  // SV5: two orders in one document → two cards, each made separately.
  await paste(demo('two-orders.txt'));
  const several = await wait(g.getByTestId('several-orders'));
  const cards = await g.getByTestId('survey-order').count();
  check('SV5', 'Surveys: a document with two works orders says "This looks like 2 orders" with a card for each',
    several && /2 orders/.test(await g.getByTestId('several-orders').innerText()) && cards === 2, `${cards} cards`);
};
