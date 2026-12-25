import { formatMoney, type InvoiceLine } from '@/domain/invoices';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';
const pounds = (pence: number) => (pence ? (pence / 100).toFixed(2) : '');

/** The rows of an invoice: ready-made items (type how many) and a few blank rows for anything else.
 *  `quick[i].hint` (I4) is a "Last time: £X" line under that item's price – a hint only, never filled in. */
export function LineRows({ quick, lines, blanks }: { quick?: { description: string; pricePence: number; hint?: string | null }[]; lines?: InvoiceLine[]; blanks: number }) {
  const rows: { d: string; q: string; p: string; quick: boolean; hint?: string | null }[] = [
    ...(quick ?? []).map((i) => ({ d: i.description, q: '', p: pounds(i.pricePence), quick: true, hint: i.hint })),
    ...(lines ?? []).map((l) => ({ d: l.description, q: String(l.quantity), p: pounds(l.unitPence), quick: false })),
    ...Array.from({ length: blanks }, () => ({ d: '', q: '', p: '', quick: false })),
  ];
  return (
    <div className="space-y-3" data-testid="invoice-lines">
      {rows.map((r, i) => (
        <div key={i} className="rounded-[12px] bg-white p-3">
          {r.quick ? (
            <>
              <input type="hidden" name={`d${i}`} value={r.d} /><input type="hidden" name={`quick${i}`} value="1" />
              <b className="block text-[17px]">{r.d}</b>
            </>
          ) : (
            <label className="block"><span className="text-sm font-semibold text-dim">{r.d ? 'Item' : 'Something else'}</span><input name={`d${i}`} defaultValue={r.d} placeholder="What was it?" className={input} /></label>
          )}
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="block"><span className="text-sm font-semibold">How many</span><input name={`q${i}`} defaultValue={r.q} inputMode="decimal" className={input} /></label>
            <label className="block"><span className="text-sm font-semibold">Price each (£)</span><input name={`p${i}`} defaultValue={r.p} inputMode="decimal" className={input} /></label>
          </div>
          {r.hint && <p className="mt-1 text-right text-sm font-semibold text-dim" data-testid="last-price">{r.hint}</p>}
        </div>
      ))}
    </div>
  );
}

export { formatMoney };
