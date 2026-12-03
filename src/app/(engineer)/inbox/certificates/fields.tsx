import type { PassFail, YesNo } from '@/domain/gsr';

export const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
export const bigBtn = 'flex min-h-14 w-full items-center justify-center rounded-[12px] text-[17px] font-bold';

/** A question with big tap buttons. Nothing is pre-selected unless it was already answered. */
export function Choice({ name, label, value, options, twoColumns }: { name: string; label: string; value: YesNo | PassFail | string | null | undefined; options: [string, string][]; twoColumns?: boolean }) {
  return (
    <fieldset className="space-y-1">
      <legend className="font-semibold">{label}</legend>
      <div className={twoColumns ? 'grid grid-cols-2 gap-2' : 'flex gap-2'}>
        {options.map(([v, text]) => (
          <label key={v} className="flex-1">
            <input type="radio" name={name} value={v} defaultChecked={value === v} className="peer sr-only" />
            <span className="flex min-h-12 cursor-pointer items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-semibold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2">{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export const YN: [string, string][] = [['yes', 'Yes'], ['no', 'No']];
export const PFN: [string, string][] = [['pass', 'Pass'], ['fail', 'Fail'], ['na', 'N/A']];
export const YNN: [string, string][] = [['yes', 'Yes'], ['no', 'No'], ['na', 'N/A']];

export const Text = ({ name, label, value, ...rest }: { name: string; label: string; value?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block"><span className="font-semibold">{label}</span><input name={name} defaultValue={value ?? ''} className={input} {...rest} /></label>
);
