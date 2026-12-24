import Link from 'next/link';
import { CalendarDays, FileText, Inbox, Menu, Phone, Settings as Cog, Sun, Users } from 'lucide-react';
import type { Engineer } from '@/db/schema';
import { isFeatureOn } from '@/server/features';
import { todayHomeOn } from '@/server/today';

export type AppTab = 'today' | 'inbox' | 'jobs' | 'customers' | 'paperwork' | 'more';

/** N2: the app laid out around Gary's day (five tabs, grouped Inbox, the job as a flow). */
export const layoutOn = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'appLayout');

/** The settings hub (/inbox/more): called More with the new layout, Settings before it. Used for its back links. */
export const moreHub = (eng: Pick<Engineer, 'settings'>) => ({ href: '/inbox/more', label: layoutOn(eng) ? 'More' : 'Settings' });

/**
 * Bottom tab bar at thumb height. New layout: Inbox · Diary (N4, was Jobs) · Customers · Paperwork · More. Before it: Inbox · Jobs · Paperwork ·
 * Settings, with customers inside Paperwork. Jobs only with Book it on; Customers and Paperwork only with paperwork on.
 * With todayHome: Today · Callers (the Inbox) · Diary · Paperwork · More; customers are reached from Paperwork and More, and light Paperwork.
 */
export function AppTabs({ eng, active, newCount = 0 }: { eng: Engineer; active: AppTab; newCount?: number }) {
  const five = layoutOn(eng);
  const paperwork = isFeatureOn(eng, 'paperwork');
  const today = todayHomeOn(eng);
  const lit = (!five || today) && active === 'customers' ? 'paperwork' : active;
  const tabs = [
    { key: 'today', href: '/inbox/today', label: 'Today', Icon: Sun, show: today },
    { key: 'inbox', href: '/inbox', label: today ? 'Callers' : 'Inbox', Icon: today ? Phone : Inbox, show: true },
    { key: 'jobs', href: '/inbox/jobs', label: five ? 'Diary' : 'Jobs', Icon: CalendarDays, show: isFeatureOn(eng, 'bookIt') || (isFeatureOn(eng, 'certReminders') && isFeatureOn(eng, 'certificates') && paperwork) },
    { key: 'customers', href: '/inbox/customers', label: 'Customers', Icon: Users, show: five && !today && paperwork },
    { key: 'paperwork', href: '/inbox/paperwork', label: 'Paperwork', Icon: FileText, show: paperwork },
    { key: 'more', href: '/inbox/more', label: five ? 'More' : 'Settings', Icon: five ? Menu : Cog, show: true },
  ].filter((t) => t.show);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-white/90 pb-[max(env(safe-area-inset-bottom),8px)] backdrop-blur-xl backdrop-saturate-150">
      <ul className="mx-auto flex max-w-lg">
        {tabs.map(({ key, href, label, Icon }) => {
          const on = key === lit;
          return (
            <li key={key} className="flex-1">
              <Link href={href} aria-current={on ? 'page' : undefined} className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[13px] ${on ? 'font-semibold text-cold-ink' : 'font-medium text-dim'}`}>
                <Icon aria-hidden strokeWidth={on ? 2.4 : 2} fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.2 : 0} className="size-6" />
                <span>{label}</span>
                {key === 'inbox' && newCount > 0 && (
                  <span className="absolute top-1 left-[calc(50%+6px)] flex h-5 min-w-5 items-center justify-center rounded-full bg-alarm px-1.5 text-[13px] leading-none font-bold text-white" aria-label={`${newCount} new`}>{newCount}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** AP1: page header – a large title on the background colour, the back link above it in the accent colour, an optional action on the right. */
export function AppHeader({ title, sub, back, right }: { title: string; sub?: React.ReactNode; back?: { href: string; label: string }; right?: React.ReactNode }) {
  return (
    <header className="px-4 pt-3 pb-2 text-van">
      {back && <Link href={back.href} className="-ml-1 inline-flex min-h-11 items-center px-1 text-[17px] text-cold-ink" aria-label={`Back to ${back.label}`}>‹ {back.label}</Link>}
      <div className={`flex items-center justify-between gap-3 ${back ? '' : 'pt-2'}`}>
        <h1 className="min-w-0 truncate font-cond text-[32px] leading-tight font-bold tracking-[0.01em]" title={title}>{title}</h1>
        {right}
      </div>
      {sub && <div className="text-[15px] leading-snug text-dim">{sub}</div>}
    </header>
  );
}
