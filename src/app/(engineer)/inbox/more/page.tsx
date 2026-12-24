import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { getDb } from '@/db/client';
import { PRESETS, currentPreset } from '@/domain/availability';
import { getBusinessDetails } from '@/server/business';
import { isDemo } from '@/server/demo';
import { todayHomeOn } from '@/server/today';
import { isFeatureOn } from '@/server/features';
import { rebookOn } from '@/server/rebook';
import { requireEngineer } from '@/server/session';
import { roundsOf } from '@/server/rounds';
import { hourLabel } from '@/domain/availability';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { Group, Row as GRow } from '@/components/ui/grouped';
import { logoutAction } from '../../login/actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const eng = await requireEngineer();
  return { title: layoutOn(eng) ? 'More' : 'Settings' };
}

function Row({ href, title, sub, alert }: { href: string; title: string; sub: string; alert?: boolean }) {
  return (
    <Link href={href} className="flex min-h-[64px] items-center justify-between gap-3 border-b border-steel bg-white px-4 py-3 last:border-b-0">
      <span>
        <span className="block text-[17px] font-bold">{title}</span>
        <span className={`block text-[14.5px] ${alert ? 'font-bold text-ochre-ink' : 'text-dim'}`}>{sub}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
    </Link>
  );
}

const awayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Set-up things Gary changes now and then: his calls, his business details, ideas, log out. */
// N3: with the new layout the row texts are one line each so More fits a phone screen (under 1,200px at 375px).
export default async function SettingsHubPage() {
  const eng = await requireEngineer();
  const db = await getDb();
  const preset = currentPreset(eng.settings);
  const hours = PRESETS.find((p) => p.id === preset)?.label ?? 'Your own hours';
  const paperwork = isFeatureOn(eng, 'paperwork');
  const biz = paperwork ? await getBusinessDetails(db, eng.id) : null;
  const away = eng.settings.away?.until ?? null;
  const five = layoutOn(eng);

  if (five) {
    // AP6: grouped like a phone's Settings; each row shows its state on the right.
    const days = isFeatureOn(eng, 'serviceRounds') && rebookOn(eng) ? roundsOf(eng) : null;
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="More" />
        {/* todayHome: Customers gave its tab to Today, so it's the first row here. */}
        {paperwork && todayHomeOn(eng) && <Group testId="more-customers"><GRow href="/inbox/customers?from=more" title="Customers" /></Group>}
        <Group title="Your business" footer="Your hours decide when calls ring you. Any other time the answerphone takes a message.">
          {paperwork && <GRow href="/inbox/settings/business" title="Business details" value={biz ? 'Complete ✓' : 'Not filled in'} tone={biz ? 'normal' : 'alarm'} />}
          {days && <GRow href="/inbox/settings/rounds" title="Your days" value={`${days.perDay} a day from ${hourLabel(days.start)}`} />}
          {!isDemo() && <GRow href="/inbox/settings/calls" title="My calls" value={eng.settings.divertCalls ? 'Missed calls come here' : 'Not set up'} />}
          <GRow href="/inbox/settings" title="Working hours" value={preset === 'weekdays' ? 'Weekdays, 3–7pm' : preset ? 'Weekdays and Sat' : 'Your own'} />
          <GRow href="/inbox/settings?away=1" title="Going away" value={away ? `Until ${awayLabel(away)}` : 'Off'} tone={away ? 'alarm' : 'normal'} />
          <GRow href="/inbox/settings/alerts" title="Alerts and texts" />
          {paperwork && isFeatureOn(eng, 'calendarFeed') && isFeatureOn(eng, 'bookIt') && <GRow href="/inbox/settings/calendar" title="Add to my phone calendar" />}
        </Group>
        {(paperwork && ((isFeatureOn(eng, 'contractWork') && isFeatureOn(eng, 'routeDay')) || isFeatureOn(eng, 'invoices'))) && (
          <Group title="Work">
            {isFeatureOn(eng, 'contractWork') && isFeatureOn(eng, 'routeDay') && <GRow href="/inbox/contracts" title="Contract work" value="On" />}
            {isFeatureOn(eng, 'invoices') && <GRow href="/inbox/invoices/settings" title="Invoice numbers and prices" />}
          </Group>
        )}
        {(isFeatureOn(eng, 'feedback') || isFeatureOn(eng, 'referrals')) && (
          <Group title="Help">
            {isFeatureOn(eng, 'feedback') && <GRow href="/inbox/feedback" title="Ideas and questions" />}
            {isFeatureOn(eng, 'referrals') && <GRow href="/inbox/referrals" title="Refer a friend" />}
          </Group>
        )}
        <form action={logoutAction} className="mt-8 text-center"><button className="min-h-11 px-4 text-[17px] font-semibold text-alarm">Log out</button></form>
        <AppTabs eng={eng} active="more" />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      {five ? <AppHeader title="More" sub="Settings, help and log out" /> : <AppHeader title="Settings" sub="Your calls, your business and your account" />}
      <div className={`${five ? 'space-y-4' : 'space-y-5'} px-[18px] pt-4`}>
        <section>
          <h2 className="mb-1.5 font-cond text-[22px] font-semibold">Your calls</h2>
          {/* U3: the answerphone switch lives on the Inbox header only. */}
          <div className="overflow-hidden rounded-[12px]">
            {!isDemo() && <Row href="/inbox/settings/calls" title="My calls" sub={eng.settings.divertCalls ? 'Calls you miss come here' : 'Send calls you miss to Plumbers Mate'} />}
            <Row href="/inbox/settings" title="Working hours" sub={hours} />
            <Row href="/inbox/settings?away=1" title="Going away" sub={away ? `Away until ${awayLabel(away)}` : (five ? 'Holiday or day off' : 'Holiday or day off – tell customers when you’re back')} alert={!!away} />
            <Row href="/inbox/settings/alerts" title="Alerts and texts" sub={five ? 'Ring time, daily summary, alerts' : 'How long it rings, your daily summary, urgent alerts'} />
          </div>
        </section>

        {paperwork && (
          <section>
            <h2 className="mb-1.5 font-cond text-[22px] font-semibold">Your business</h2>
            <div className="overflow-hidden rounded-[12px]">
              <Row href="/inbox/settings/business" title="Business details" sub={biz ? 'Name, Gas Safe number, bank details and logo' : (five ? 'Not filled in yet – needed on paperwork' : 'Not filled in yet – they go on every record and invoice')} alert={!biz} />
              {isFeatureOn(eng, 'calendarFeed') && isFeatureOn(eng, 'bookIt') && <Row href="/inbox/settings/calendar" title="Add to my phone calendar" sub={five ? 'Booked jobs in your calendar' : 'Booked jobs show up in your phone’s calendar'} />}
              {isFeatureOn(eng, 'serviceRounds') && rebookOn(eng) && <Row href="/inbox/settings/rounds" title="Your days" sub="Services a day, start time" />}
              {isFeatureOn(eng, 'contractWork') && isFeatureOn(eng, 'routeDay') && <Row href="/inbox/contracts" title="Contract work" sub="Rates, CIS and what you're owed" />}
              {isFeatureOn(eng, 'invoices') && <Row href="/inbox/invoices/settings" title="Invoice numbers and prices" sub={five ? 'Next number and quick items' : 'Your next invoice number and the items you add often'} />}
            </div>
          </section>
        )}

        {isFeatureOn(eng, 'referrals') && (
          <section>
            <h2 className="mb-1.5 font-cond text-[22px] font-semibold">Share Plumbers Mate</h2>
            <div className="overflow-hidden rounded-[12px]">
              <Row href="/inbox/referrals" title="People you’ve introduced" sub={five ? 'Trades who tried it from your link' : 'Trades who asked to try it after seeing your link'} />
            </div>
          </section>
        )}

        {isFeatureOn(eng, 'feedback') && (
          <section>
            <h2 className="mb-1.5 font-cond text-[22px] font-semibold">{five ? 'Help' : 'Help shape Plumbers Mate'}</h2>
            <div className="overflow-hidden rounded-[12px]">
              <Row href="/inbox/feedback" title="Ideas and questions" sub="Tell Matt what would save you time" />
            </div>
          </section>
        )}

        <form action={logoutAction}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel bg-white font-bold">Log out</button></form>
      </div>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
