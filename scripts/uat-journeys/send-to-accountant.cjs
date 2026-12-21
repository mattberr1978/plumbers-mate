// X1: Send to my accountant – save the accountant's email, see month-by-month totals, pick this month, get the CSV and PDF.
// Runs after invoices.cjs, so this month has at least Ivy Invoice's paid invoice.
module.exports = async ({ BASE, g, check }) => {
  await g.goto(`${BASE}/inbox/settings/business/getting-paid`);
  await g.getByLabel('Your accountant’s email (optional)').fill('books@example.com');
  await g.getByRole('button', { name: 'Save', exact: true }).click();
  await g.getByText('Saved ✓').waitFor({ timeout: 10000 });

  await g.goto(`${BASE}/inbox/invoices`);
  const monthly = await g.getByTestId('monthly-totals').waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('AX1', 'Accountant: month-by-month totals on the Invoices page', monthly);

  await g.getByTestId('to-accountant').click();
  await g.getByTestId('acc-months').getByRole('link').first().click();
  await g.waitForURL(/period=\d{4}-\d{2}/, { timeout: 10000 });
  const totals = await g.getByTestId('acc-totals').innerText();
  const to = await g.getByTestId('acc-to').innerText();
  const mailto = (await g.getByTestId('accountant-send').getAttribute('data-mailto')) ?? '';
  check('AX2', 'Accountant: this month shows invoiced / paid / unpaid and goes to the saved email',
    /Invoiced/.test(totals) && /Paid/.test(totals) && /Unpaid/.test(totals) && !/· 0 invoices/.test(totals) && /books@example\.com/.test(to) && mailto.startsWith('mailto:books@example.com?subject='), `${totals} | ${to}`);

  const csvRes = await g.request.get(new URL((await g.getByTestId('acc-csv').getAttribute('href')) ?? '', BASE).toString());
  const csv = await csvRes.text();
  check('AX3', 'Accountant: the spreadsheet lists the invoices', csvRes.ok() && /Invoice number,Date,Customer,Job address,Total \(£\),Paid date,Status/.test(csv) && /Ivy Invoice/.test(csv) && /attachment/.test(csvRes.headers()['content-disposition'] ?? ''), csv.slice(0, 200));

  const pdfRes = await g.request.get(new URL((await g.getByTestId('acc-pdf').getAttribute('href')) ?? '', BASE).toString());
  const pdf = await pdfRes.body();
  check('AX4', 'Accountant: the one-page summary is a PDF', pdfRes.ok() && pdf.subarray(0, 5).toString() === '%PDF-');
};
