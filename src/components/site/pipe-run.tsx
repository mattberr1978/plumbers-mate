/**
 * Services as a pipe run (W3): a vertical pipe with a valve at each service. New boilers is the dark, highlighted stop.
 */
export default function PipeRun({ first }: { first: string }) {
  const stops = [
    { title: 'New boilers', body: `Send a few photos of your old one and ${first} talks you through the options before visiting.`, chip: 'Quote from photos', big: true },
    { title: 'Breakdowns', body: 'No heating or hot water? Leave a message with your postcode – you get a text straight away.', chip: 'Text back in seconds' },
    { title: 'Boiler servicing', body: `About an hour, to keep it safe and in warranty. ${first} pencils next year’s in for you.`, chip: 'Booked a year ahead' },
    { title: 'Landlord certificates', body: 'Gas safety records for landlords and letting agents, sent the same day.', chip: 'CP12 same day' },
    { title: 'General plumbing', body: 'Leaks, taps, radiators, valves and the jobs that never quite get done.', chip: 'Small jobs too' },
  ];
  return (
    <ul aria-label="Services" className="relative pl-11 before:absolute before:top-2 before:bottom-2 before:left-3.5 before:w-2.5 before:rounded-[5px] before:bg-pipe">
      {stops.map((s) => (
        <li
          key={s.title}
          className={`relative mb-3.5 rounded-[14px] border-2 p-4 before:absolute before:top-5 before:-left-10 before:size-[22px] before:rounded-full before:border-[5px] before:border-pipe before:bg-van ${
            s.big ? 'nb-dark border-van bg-van text-white shadow-[4px_4px_0_var(--color-pipe)]' : 'border-nb-ink bg-white shadow-hard'
          }`}
        >
          <h3 className="font-nb-head text-[26px] leading-none font-extrabold uppercase">{s.title}</h3>
          <p className={`mt-1.5 leading-[1.45] ${s.big ? 'text-on-van' : 'text-nb-dim'}`}>{s.body}</p>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className={`inline-block rounded-md border-[1.5px] px-2 py-1.5 font-nb-head text-[13px] leading-none font-semibold tracking-[0.1em] uppercase ${s.big ? 'border-pipe bg-pipe text-van' : 'border-nb-ink bg-notebook'}`}>{s.chip}</span>
            {s.big && (
              <a href="#enquiry" data-quote className="inline-flex min-h-11 items-center font-nb-head text-[18px] font-extrabold tracking-[0.04em] text-white uppercase underline decoration-pipe decoration-2 underline-offset-4">
                Get a boiler quote <span aria-hidden="true">&nbsp;→</span>
              </a>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
