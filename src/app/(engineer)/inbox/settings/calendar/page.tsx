import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { config } from '@/config';
import { ensureCalendarSecret } from '@/server/calendar';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { resetCalendarAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Phone calendar' };

export default async function CalendarPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'calendarFeed') || !isFeatureOn(eng, 'bookIt')) notFound();
  const secret = await ensureCalendarSecret(await getDb(), eng);
  const https = `${config().APP_URL.replace(/\/$/, '')}/cal/${secret}.ics`;
  const webcal = https.replace(/^https?:/, 'webcal:');
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Phone calendar" sub="Your booked jobs, in your phone’s calendar" back={{ href: '/inbox/more', label: 'Settings' }} />
      <div className="space-y-4 px-[18px] pt-4">
        <a href={webcal} data-testid="calendar-add" className="flex min-h-[60px] items-center justify-center rounded-[14px] bg-van px-4 text-[18px] font-bold text-white">Add to my phone calendar</a>
        <p className="text-[16px] text-dim">Tap the button on your phone. New bookings appear on their own. The calendar shows the job, the area and the postcode, never a customer’s phone number.</p>
        <div className="rounded-[16px] bg-white p-4">
          <p className="text-[15px] font-bold">Or paste this link into Google Calendar (Other calendars → From URL)</p>
          <input readOnly value={https} aria-label="Calendar link" className="mt-2 w-full rounded-[10px] border border-steel p-3 text-[14px]" />
        </div>
        <form action={resetCalendarAction}>
          <p className="mb-2 text-[15px] text-dim">Shared the link by mistake? Make a new one. The old one stops working and you add the new one to your phone.</p>
          <button className="min-h-[56px] w-full rounded-[14px] border-2 border-steel bg-white px-4 text-[17px] font-bold">Make a new link</button>
        </form>
      </div>
      <AppTabs eng={eng} active="settings" />
    </main>
  );
}
