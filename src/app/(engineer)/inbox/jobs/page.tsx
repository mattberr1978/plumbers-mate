import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { listDueSoon, remindersOn } from '@/server/reminders';
import { dueLabel } from '@/domain/reminders';
import { longDate } from '@/domain/gsr';
import { bookInDueAction } from '../actions';
import { listInbox } from '@/server/inbox';
import { listJobs } from '@/server/jobs';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { TravelMinutes } from '@/components/inbox/bits';
import { travelBand } from '@/domain/travel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Jobs' };

export default async function JobsPage() {
  const eng = await requireEngineer();
  const booking = isFeatureOn(eng, 'bookIt');
  if (!booking && !remindersOn(eng)) redirect('/inbox');
  const db = await getDb();
  const days = await listJobs(db, eng, systemClock);
  const waiting = (await listInbox(db, eng.id, systemClock)).length;
  const dueSoon = await listDueSoon(db, eng, systemClock);

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Jobs" sub={booking ? "Everything booked, soonest first" : "Coming up"} />
      {booking && (days.length === 0 ? (
        <p className="px-8 py-12 text-center text-lg text-dim" data-testid="jobs-empty">
          {waiting > 0
            ? <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">{waiting} {waiting === 1 ? 'enquiry' : 'enquiries'} waiting</Link></>
            : <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">check your inbox</Link></>}
        </p>
      ) : (
        <div data-testid="jobs-list">
          {days.map((d, i) => (
            <section key={d.date} aria-labelledby={`day-${d.date}`}>
              {d.later && !days[i - 1]?.later && <p className="mt-3 border-t-2 border-steel px-[18px] pt-3 text-[15px] font-bold text-dim">After this week</p>}
              <h2 id={`day-${d.date}`} className="px-[18px] pt-4 pb-1.5 font-cond text-[22px] font-semibold text-dim">{d.label}</h2>
              <ul className="bg-white">
                {d.jobs.map((j) => (
                  <li key={j.bookingId} className="border-b border-steel">
                    <Link href={`/inbox/${j.enquiryId}`} className="flex min-h-[76px] items-center gap-4 px-[18px] py-3 active:bg-enamel">
                      <span className="w-[5.5rem] shrink-0 font-cond text-[22px] leading-none font-bold">{j.when}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{j.name}</span>
                        <span className="mt-0.5 block truncate text-base text-van-2">{j.jobLabel}</span>
                        {j.area && <span className="block truncate text-sm text-dim">{j.area}</span>}
                      </span>
                      {j.travelMinutes !== null && <TravelMinutes band={travelBand(j.travelMinutes, eng.settings)} minutes={j.travelMinutes} />}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ))}
      {dueSoon.length > 0 && (
        <section aria-labelledby="due-soon" data-testid="due-soon">
          <h2 id="due-soon" className="px-[18px] pt-6 pb-1.5 font-cond text-[22px] font-semibold text-dim">Due soon</h2>
          <ul className="bg-white">
            {dueSoon.map((d) => (
              <li key={d.documentId} className="flex items-center gap-3 border-b border-steel px-[18px] py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{d.name}</span>
                  <span className="mt-0.5 block truncate text-base text-van-2">{d.address}</span>
                  <span className={`block text-sm ${d.days < 0 ? 'font-bold text-alarm' : 'text-dim'}`}>
                    {dueLabel(d.days)} · {longDate(d.dueDate)}{d.asked ? ' · Said YES' : d.reminded ? ' · Reminder sent' : ''}
                  </span>
                </span>
                <form action={bookInDueAction.bind(null, d.documentId)}>
                  <button className="min-h-12 rounded-[12px] bg-van px-4 font-cond text-lg font-bold text-white">{d.enquiryId ? 'Open' : 'Book in'}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
