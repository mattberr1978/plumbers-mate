/**
 * The front page's phone pictures: a plain phone outline with app-style screens drawn in HTML (not screenshots),
 * so they stay sharp and match the app. They tell one made-up day: 18 jobs on the list, 16 done, 2 no access, and
 * two private callers to ring. Every name, address and job number is invented. Each picture is one image to a screen
 * reader, so its label has to say what the picture shows.
 */
import type { ReactNode } from 'react';

/** `cut`: on a small screen the phone runs off the bottom of its section, which keeps the page short. */
export function Phone({ children, label, note, cut = false }: { children: ReactNode; label: string; note?: string; cut?: boolean }) {
  return (
    <figure className="mx-auto w-full max-w-[330px]">
      <div role="img" aria-label={label} className={`rounded-[42px] bg-[#0f171c] p-3 ${cut ? 'max-md:rounded-b-none max-md:pb-0 md:shadow-[0_30px_60px_-30px_rgb(15_23_28/0.6)]' : 'shadow-[0_30px_60px_-30px_rgb(15_23_28/0.6)]'}`}>
        <div className={`overflow-hidden rounded-[32px] bg-enamel ${cut ? 'max-md:rounded-b-none' : ''}`}>
          <div className="flex h-7 items-center justify-center bg-van"><span className="h-1.5 w-16 rounded-full bg-[#0f171c]" /></div>
          {children}
        </div>
      </div>
      {note && <figcaption className="mt-3 text-center text-[15px] text-on-van">{note}</figcaption>}
    </figure>
  );
}

const arrive = 'motion-safe:animate-[pm-in_.5s_ease-out_both]';
const small = 'font-cond text-[14px] font-bold tracking-wide uppercase';

function Bar({ title, sub }: { title: string; sub: string }) {
  return <div className="bg-van px-4 pt-1 pb-3 text-white"><p className="font-cond text-[24px] leading-7 font-bold">{title}</p><p className="text-[14px] text-on-van">{sub}</p></div>;
}

function Slot({ s }: { s: 'AM' | 'PM' }) {
  return <span className={`rounded px-1.5 py-0.5 text-[13px] leading-4 font-bold ${s === 'AM' ? 'bg-cold-soft text-cold-ink' : 'bg-[#e6f3ec] text-go'}`}>{s}</span>;
}

/** Hero: the next job on the list, and one of his own callers looked after while he's on it. */
export function NextStopScreen() {
  return (
    <div>
      <Bar title="Today’s list" sub="12 to go · 5 done · 1 no access" />
      <div className="space-y-3 p-3">
        <div className="rounded-[12px] bg-paper p-3.5">
          <p className={`${small} flex items-center gap-2 text-pipe-ink`}>Next · 4 min drive <Slot s="AM" /></p>
          <p className="mt-1 font-cond text-[27px] leading-[30px] font-bold text-van">5 Quarry Mews</p>
          <p className="text-[14px] text-dim">Gas safety check · Job 88222</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[16px] font-semibold">
            <span className="rounded-[12px] bg-go py-3 text-white">Done ✓</span>
            <span className="rounded-[12px] bg-alarm-soft py-3 text-alarm">No access</span>
          </div>
        </div>
        <div className={`${arrive} rounded-[12px] border-2 border-pipe bg-paper p-3.5 [animation-delay:.6s]`}>
          <p className={`${small} text-pipe-ink`}>Your own customer · 10:41</p>
          <p className="mt-1 font-cond text-[22px] leading-6 font-bold text-van">Missed call from Tom R.</p>
          <p className="mt-1.5 text-[15px] font-semibold text-go">✓ Text sent to your caller</p>
          <p className="mt-0.5 text-[14px] leading-5 text-nb-ink">“Sorry I missed you, I’m on a job. What do you need?”</p>
        </div>
      </div>
    </div>
  );
}

/** Morning: the contractor's message as it came, and the same jobs in driving order. */
export function PasteToRouteScreen() {
  const pasted = ['88213 14 Larkfield Rd AM', '88214 3 Tanner’s Walk PM', '88215 61 Orchard Rise AM', '88216 8 Millpond Close PM', '88217 22 Saddler St AM'];
  const route: [string, 'AM' | 'PM', string?][] = [['14 Larkfield Rd', 'AM'], ['22 Saddler St', 'AM'], ['3 Tanner’s Walk', 'PM', 'Passing it: knock early'], ['61 Orchard Rise', 'AM'], ['8 Millpond Close', 'PM']];
  return (
    <div>
      <Bar title="Paste today’s list" sub="Straight from the message" />
      <div className="p-3">
        <p className="rounded-[18px] rounded-bl-[6px] bg-steel px-3.5 py-2.5 text-[14px] leading-[21px] text-nb-ink">
          Morning, jobs for today<br />{pasted.map((l) => <span key={l}>{l}<br /></span>)}+ 13 more
        </p>
        <p className="py-1.5 text-center font-cond text-[17px] font-bold text-van">↓ Your route, in order</p>
        <ol className="divide-y divide-steel rounded-[12px] bg-paper">
          {route.map(([a, s, tip], i) => (
            <li key={a} className="flex items-center gap-3 px-3 py-2">
              <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[14px] font-bold text-white ${s === 'AM' ? 'bg-cold' : 'bg-go'}`}>{i + 1}</span>
              <span className="min-w-0 flex-1"><b className="block text-[15px] leading-5 text-van">{a}</b>{tip && <span className="block text-[13px] leading-4 text-dim">{tip}</span>}</span>
              <Slot s={s} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Bubble({ from, children, time, delay = '' }: { from: 'them' | 'you'; children: ReactNode; time: string; delay?: string }) {
  const them = from === 'them';
  return (
    <div className={`flex flex-col ${them ? 'items-start' : 'items-end'} ${arrive} ${delay}`}>
      <p className={`max-w-[88%] rounded-[18px] px-3.5 py-2 text-[15px] leading-snug ${them ? 'rounded-bl-[6px] bg-steel text-nb-ink' : 'rounded-br-[6px] bg-van text-white'}`}>{children}</p>
      <span className="mt-0.5 px-1 text-[13px] text-dim">{time}</span>
    </div>
  );
}

/** On the list: the missed call, the text back, the reply and the big-job alert. */
export function CallerScreen() {
  return (
    <div className="space-y-2.5 px-3.5 pt-3 pb-4">
      <p className="text-center text-[13px] font-bold text-alarm">Missed call · 10:41</p>
      <Bubble from="you" time="10:41 · sent for you">Sorry I missed you, I’m on a job. What do you need, and what’s your postcode? I’ll ring you back.</Bubble>
      <Bubble from="them" time="10:43" delay="[animation-delay:.3s]">New combi please, old back boiler coming out. SE12</Bubble>
      <div className={`${arrive} rounded-[14px] border-2 border-pipe bg-paper p-3 [animation-delay:.6s]`}>
        <p className={`${small} text-pipe-ink`}>Alert on your phone</p>
        <p className="mt-0.5 font-cond text-[23px] leading-tight font-bold text-van">£ Big job: new combi</p>
        <p className="text-[14px] text-dim">Tom R. · SE12 · Ring back</p>
      </div>
    </div>
  );
}

/** Home time: the tally to copy, then the private callers to ring. */
export function TallyScreen() {
  const jobs: [string, string, boolean][] = [['88213', '14 Larkfield Rd', true], ['88217', '22 Saddler St', true], ['88216', '8 Millpond Close', false]];
  const ring = [['Tom R.', 'New combi, SE12'], ['Sue M.', 'Yearly service, SE13']];
  return (
    <div>
      <Bar title="List finished ✓" sub="16 done · 2 no access" />
      <div className="p-3">
        <ul className="divide-y divide-steel rounded-[12px] bg-paper">
          {jobs.map(([ref, a, ok]) => (
            <li key={ref} className="flex items-center justify-between gap-2 px-3 py-2 text-[14px]">
              <span className="min-w-0"><b className="block text-[15px] leading-5 text-van">{a}</b><span className="text-[13px] text-dim">Job {ref}</span></span>
              <b className={`shrink-0 ${ok ? 'text-go' : 'text-alarm'}`}>{ok ? 'Done ✓' : 'No access'}</b>
            </li>
          ))}
          <li className="px-3 py-1.5 text-[14px] text-dim">+ 15 more</li>
        </ul>
        <p className="mt-2 rounded-[12px] bg-van py-3 text-center text-[16px] font-semibold text-white">Copy the tally</p>
        <p className={`${small} px-1 pt-3.5 pb-1.5 text-pipe-ink`}>Now ring your own customers</p>
        <ul className="divide-y divide-steel rounded-[12px] bg-paper">
          {ring.map(([n, w]) => (
            <li key={n} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0"><b className="block text-[15px] leading-5 text-van">{n}</b><span className="text-[14px] text-dim">{w}</span></span>
              <span className="rounded-[10px] bg-go px-4 py-1.5 text-[15px] font-semibold text-white">Ring</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
