/**
 * The front page's phone pictures: a plain phone outline with app-style screens drawn in HTML (not screenshots),
 * so they stay sharp and match the app. Every name and number is made up.
 */
import type { ReactNode } from 'react';

export function Phone({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure aria-label={label} className="mx-auto w-full max-w-[320px] rounded-[42px] bg-[#0f171c] p-3 shadow-[0_30px_60px_-30px_rgb(15_23_28/0.6)]">
      <div className="overflow-hidden rounded-[32px] bg-enamel">
        <div className="flex h-7 items-center justify-center bg-van"><span className="h-1.5 w-16 rounded-full bg-[#0f171c]" aria-hidden /></div>
        {children}
      </div>
    </figure>
  );
}

function Bubble({ from, children, time }: { from: 'them' | 'you'; children: ReactNode; time: string }) {
  const them = from === 'them';
  return (
    <div className={`flex flex-col ${them ? 'items-start' : 'items-end'} motion-safe:animate-[pm-in_.5s_ease-out_both]`}>
      <p className={`max-w-[85%] rounded-[18px] px-3.5 py-2 text-[15px] leading-snug ${them ? 'rounded-bl-[6px] bg-steel text-nb-ink' : 'rounded-br-[6px] bg-van text-white'}`}>{children}</p>
      <span className="mt-0.5 px-1 text-xs text-dim">{time}</span>
    </div>
  );
}

/** Hero: a missed call, the instant text back, the reply, and the big-job alert. */
export function MissedCallScreen() {
  return (
    <div className="space-y-2.5 px-3.5 pt-3 pb-5 [&>*:nth-child(2)]:[animation-delay:.3s] [&>*:nth-child(3)]:[animation-delay:.9s] [&>*:nth-child(4)]:[animation-delay:1.5s]">
      <p className="text-center text-xs font-bold text-alarm">Missed call · 10:41</p>
      <Bubble from="you" time="10:41 · sent for you">Sorry I missed you – I’m on a job. What do you need, and what’s your postcode? I’ll call back after 3. Gary</Bubble>
      <Bubble from="them" time="10:43">New combi quote please, old back boiler. SE12</Bubble>
      <div className="motion-safe:animate-[pm-in_.5s_ease-out_both] rounded-[14px] border-2 border-pipe bg-paper p-3">
        <p className="font-cond text-[13px] font-bold tracking-wide text-pipe-ink uppercase">Plumbers Mate · just now</p>
        <p className="mt-0.5 font-cond text-[22px] leading-tight font-bold text-van">£ Big job: new combi quote</p>
        <p className="text-[14px] text-dim">Lee SE12 · 6 min away · Call back</p>
      </div>
    </div>
  );
}

function InboxRow({ name, text, tag, tagClass, area, stripe }: { name: string; text: string; tag: string; tagClass: string; area: string; stripe: string }) {
  return (
    <li className={`border-b border-steel bg-paper py-2.5 pr-3 pl-3 ${stripe}`}>
      <b className="block font-cond text-[19px] leading-tight text-van">{name}</b>
      <span className="block truncate text-[13px] text-dim">{text}</span>
      <span className="mt-1 flex items-center gap-2 text-[12px]"><span className={`rounded px-1.5 py-0.5 font-bold ${tagClass}`}>{tag}</span><span className="text-dim">{area}</span></span>
    </li>
  );
}

/** Calls: the inbox sorted by what to do first. */
export function InboxScreen() {
  return (
    <div>
      <div className="bg-van px-3.5 pt-1 pb-3 text-white"><p className="font-cond text-[24px] font-bold">Inbox</p><p className="text-[13px] text-on-van">5 to call back</p></div>
      <p className="bg-enamel px-3.5 pt-2.5 pb-1 font-cond text-[13px] font-bold tracking-wide text-alarm uppercase">Urgent – call first</p>
      <ul>
        <InboxRow name="Caller in SE13" text="I can smell gas in the kitchen near the cooker" tag="⚠ Gas smell" tagClass="bg-alarm text-white" area="Lewisham" stripe="border-l-4 border-l-alarm" />
        <InboxRow name="Sue Marsh" text="Worcester showing EA, keeps locking out" tag="EA · no flame" tagClass="bg-cold-soft text-cold-ink" area="Lewisham" stripe="border-l-4 border-l-cold" />
      </ul>
      <p className="bg-enamel px-3.5 pt-2.5 pb-1 font-cond text-[13px] font-bold tracking-wide text-pipe-ink uppercase">Big jobs</p>
      <ul>
        <InboxRow name="Tom Reed" text="Quote for a new combi, 3 bed semi" tag="£ Big job" tagClass="bg-ochre-soft text-ochre-ink" area="Blackheath" stripe="border-l-4 border-l-pipe" />
      </ul>
      <p className="bg-enamel px-3.5 pt-2.5 pb-1 font-cond text-[13px] font-bold tracking-wide text-dim uppercase">To call back</p>
      <ul className="pb-3">
        <InboxRow name="Fatima Begum" text="Annual service for my Vaillant please" tag="Service" tagClass="bg-enamel text-dim" area="Lee" stripe="border-l-4 border-l-transparent" />
      </ul>
    </div>
  );
}

/** Rounds: Tuesday in Lee and Eltham, a little drawn route and the stops. */
export function RoundScreen() {
  const stops = [['9am', 'Margaret D.', 'Burnt Ash Hill', '6 min'], ['10am', 'Ravi C.', 'Lee Park', '4 min'], ['11am', 'Flat 1–3, 18 Hither Gn Ln', 'One landlord, one text', '7 min'], ['2pm', 'Patricia H.', 'Westmount Rd, SE9', '11 min']];
  return (
    <div>
      <div className="bg-van px-3.5 pt-1 pb-3 text-white"><p className="font-cond text-[22px] font-bold">Tue · Lee &amp; Eltham</p><p className="text-[13px] text-on-van">7 of 7 booked · 41 min driving</p></div>
      <svg viewBox="0 0 300 130" className="block w-full bg-[#e9ece6]" role="img" aria-label="Drawn map of the day's route">
        <path d="M0 95 L300 70 M70 0 L95 130 M180 0 L210 130 M0 30 L300 45" stroke="#fff" strokeWidth="7" fill="none" />
        <path d="M30 100 C60 90 70 60 95 55 S150 70 170 50 S230 30 265 60" stroke="#c2410c" strokeWidth="4" fill="none" strokeLinecap="round" />
        {[[30, 100, 'H'], [95, 55, '1'], [170, 50, '2'], [215, 38, '3'], [265, 60, '4']].map(([x, y, t]) => (
          <g key={String(t)}><circle cx={Number(x)} cy={Number(y)} r="11" fill={t === 'H' ? '#c2410c' : '#1f2d36'} stroke="#fff" strokeWidth="2" /><text x={Number(x)} y={Number(y) + 4.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">{t}</text></g>
        ))}
      </svg>
      <ol className="pb-2">
        {stops.map(([t, n, w, d], i) => (
          <li key={t} className="border-b border-steel bg-paper px-3.5 py-2">
            <span className="block text-[12px] text-dim">↓ {d} drive</span>
            <span className="flex items-baseline gap-2"><b className="font-cond text-[17px] text-van">{i + 1}. {n}</b><span className="ml-auto font-cond text-[16px] font-semibold text-van">{t}</span></span>
            <span className="block text-[13px] text-dim">{w}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Paperwork: a finished gas safety record and how it goes to the customer. */
export function RecordScreen() {
  const rows = [['Appliance', 'Combi boiler · Kitchen'], ['Safe to use', '✓ Yes'], ['Flue checks', '✓ Pass'], ['Next check due', '14 Jan 2028']];
  return (
    <div>
      <div className="bg-van px-3.5 pt-1 pb-3 text-white"><p className="font-cond text-[22px] font-bold">Gas safety record</p><p className="text-[13px] text-on-van">18 Hither Green Lane · Flat 2</p></div>
      <dl className="m-3 rounded-[12px] border border-steel bg-paper">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between border-b border-steel px-3 py-2 text-[14px] last:border-0"><dt className="text-dim">{k}</dt><dd className={`font-bold ${v.startsWith('✓') ? 'text-go' : 'text-van'}`}>{v}</dd></div>)}
      </dl>
      <p className="px-3.5 text-[13px] text-dim">Signed · ready to send</p>
      <div className="grid grid-cols-3 gap-2 p-3">
        {['WhatsApp', 'Text', 'Email'].map((x) => <span key={x} className="rounded-[10px] bg-van py-2 text-center font-cond text-[16px] font-bold text-white">{x}</span>)}
      </div>
      <p className="mx-3 mb-4 rounded-[10px] bg-ochre-soft px-3 py-2 text-[13px] text-ochre-ink">Next visit pencilled in: <b>Tue 11 Jan</b>, on your Lee round.</p>
    </div>
  );
}
