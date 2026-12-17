import type { Contract } from '@/db/schema';
import { JOB_TYPES } from '@/domain/route-day';
import { saveContractAction } from './actions';

const box = 'mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-[18px]';
const chip = 'flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const CIS = [[20, 'CIS 20%', 'registered'], [30, 'CIS 30%', 'not registered'], [0, 'Gross', 'no CIS taken']] as const;
const p = (pence: number | undefined) => (pence ? (pence / 100).toFixed(2).replace(/\.00$/, '') : '');

/** CW: one contract's name, CIS and rates per visit, in pounds. */
export function ContractForm({ c }: { c: Contract | null }) {
  return (
    <form action={saveContractAction.bind(null, c?.id ?? null)} className="space-y-4 rounded-[12px] bg-white p-4" data-testid="contract-form">
      <label className="block font-semibold">Who sends the work<input name="name" defaultValue={c?.name ?? ''} placeholder="e.g. T Brown" required className={box} /></label>
      <fieldset>
        <legend className="font-semibold">CIS</legend>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {CIS.map(([v, label, sub]) => (
            <label key={v} className="block">
              <input type="radio" name="cis" value={v} defaultChecked={(c?.cisRate ?? 20) === v} className="peer sr-only" />
              <span className={`${chip} flex-col leading-tight`}>{label}<span className="text-[12.5px] font-normal opacity-75">{sub}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">What they pay per visit (£)</legend>
        <div className="mt-1 grid grid-cols-2 gap-3">
          {JOB_TYPES.map(([k, label]) => (
            <label key={k} className="block text-[15px]">{label}<input name={k} inputMode="decimal" defaultValue={p(c?.rates[k])} placeholder="0" className={box} /></label>
          ))}
          <label className="block text-[15px]">No access<input name="noAccess" inputMode="decimal" defaultValue={p(c?.rates.noAccess)} placeholder="0" className={box} /></label>
        </div>
        <p className="mt-1 text-[14px] text-dim">Before CIS. Leave a box empty if they don’t pay for it.</p>
      </fieldset>
      <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-[20px] font-bold text-white">{c ? 'Save' : 'Add contract'}</button>
    </form>
  );
}
