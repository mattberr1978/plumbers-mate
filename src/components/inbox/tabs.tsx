import Link from 'next/link';
import { CalendarDays, FileText, Inbox, Menu, Settings as Cog, Users } from 'lucide-react';
import type { Engineer } from '@/db/schema';
import { isFeatureOn } from '@/server/features';

export type AppTab = 'inbox' | 'jobs' | 'customers' | 'paperwork' | 'more';

/** N2: the app laid out around Gary's day (five tabs, grouped Inbox, the job as a flow). */
export const layoutOn = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'appLayout');

/** The settings hub (/inbox/more): called More with the new layout, Settings before it. Used for its back links. */
export const moreHub = (eng: Pick<Engineer, 'settings'>) => ({ href: '/inbox/more', label: layoutOn(eng) ? 'More' : 'Settings' });

/**
 * Bottom tab bar at thumb height. New layout: Inbox · Diary (N4, was Jobs) · Customers · Paperwork · More. Before it: Inbox · Jobs · Paperwork ·
 * Settings, with customers inside Paperwork. Jobs only with Book it on; Customers and Paperwork only with paperwork on.
 */
export function AppTabs({ eng, active, newCount = 0 }: { eng: Engineer; active: AppTab; newCount?: number }) {
  const five = layoutOn(eng);
  const paperwork = isFeatureOn(eng, 'paperwork');
  const lit = !five && active === 'customers' ? 'paperwork' : active;
  const tabs = [
    { key: 'inbox', href: '/inbox', label: 'Inbox', Icon: Inbox, show: true },
    { key: 'jobs', href: '/inbox/jobs', label: five ? 'Diary' : 'Jobs', Icon: CalendarDays, show: isFeatureOn(eng, 'bookIt') || (isFeatureOn(eng, 'certReminders') && isFeatureOn(eng, 'certificates') && paperwork) },
    { key: 'customers', href: '/inbox/customers', label: 'Customers', Icon: Users, show: five && paperwork },
    { key: 'paperwork', href: '/inbox/paperwork', label: 'Paperwork', Icon: FileText, show: paperwork },
    { key: 'more', href: '/inbox/more', label: five ? 'More' : 'Settings', Icon: five ? Menu : Cog, show: true },
  ].filter((t) => t.show);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-steel bg-white pb-[max(env(safe-area-inset-bottom),12px)]">
      <ul className="mx-auto flex max-w-lg">
        {tabs.map(({ key, href, label, Icon }) => {
          const on = key === lit;
          return (
            <li key={key} className="flex-1">
              <Link href={href} aria-current={on ? 'page' : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 ${five ? 'text-[12.5px]' : 'text-[13.5px]'} ${on ? 'font-bold text-van' : 'text-dim'}`}>
                <Icon aria-hidden strokeWidth={2.2} className={`size-[22px] ${on ? 'text-ochre' : ''}`} />
                <span>{label}{key === 'inbox' && newCount > 0 && <span className="ml-1 rounded-full bg-alarm px-1.5 text-xs font-bold text-white" aria-label={`${newCount} new`}>{newCount}</span>}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Slate page header used across the app. */
export function AppHeader({ title, sub, back, right }: { title: string; sub?: React.ReactNode; back?: { href: string; label: string }; right?: React.ReactNode }) {
  return (
    <header className="bg-van px-[18px] pt-3 pb-4 text-white">
      {back && <Link href={back.href} className="mb-1 inline-flex min-h-8 items-center text-[15px] text-van-mute" aria-label={`Back to ${back.label}`}>‹ {back.label}</Link>}
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="min-w-0 truncate font-cond text-[30px] leading-tight font-bold tracking-[0.01em]" title={title}>{title}</h1>
        {right}
      </div>
      {sub && <div className="mt-0.5 text-base text-van-mute">{sub}</div>}
    </header>
  );
}
