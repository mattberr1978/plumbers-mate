/**
 * N2: the Inbox grouped by what to do first. Pure – the page passes the rows it already has.
 *   Urgent – call first: gas smell, then vulnerable people, then no heat (incl. lockout fault codes).
 *   Big jobs: new boilers (only flagged while the big-job feature is on).
 *   To call back: the rest, oldest first.
 *   Waiting on them: put off with Later, or called back and waiting for their photos.
 * Urgent always wins, so a gas smell never hides under Waiting. Empty groups are left out.
 */
export type InboxGroupKey = 'urgent' | 'big' | 'callBack' | 'waiting';

export interface GroupItem {
  id: string;
  flags: string[];
  bigJob: boolean;
  faultNoHeat: boolean;
  createdAt: Date;
  waiting?: boolean;
}

export interface InboxGroup<T> { key: InboxGroupKey; title: string; items: T[] }

export const GROUP_TITLES: Record<InboxGroupKey, string> = {
  urgent: 'Urgent – call first',
  big: 'Big jobs',
  callBack: 'To call back',
  waiting: 'Waiting on them',
};

const ORDER: InboxGroupKey[] = ['urgent', 'big', 'callBack', 'waiting'];

/** 0 gas smell, 1 vulnerable, 2 no heat; null when not urgent. */
function urgentRank(i: GroupItem): number | null {
  if (i.flags.includes('gas_smell')) return 0;
  if (i.flags.includes('vulnerable')) return 1;
  if (i.flags.includes('no_heat') || i.faultNoHeat) return 2;
  return null;
}

export function groupOf(i: GroupItem): InboxGroupKey {
  if (urgentRank(i) !== null) return 'urgent';
  if (i.waiting) return 'waiting';
  if (i.bigJob) return 'big';
  return 'callBack';
}

export function groupInbox<T extends GroupItem>(items: T[]): InboxGroup<T>[] {
  const by = new Map<InboxGroupKey, T[]>(ORDER.map((k) => [k, []]));
  for (const i of items) by.get(groupOf(i))!.push(i);
  // Array.prototype.sort is stable, so ties keep the order they came in.
  by.get('urgent')!.sort((a, b) => urgentRank(a)! - urgentRank(b)!);
  by.get('callBack')!.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return ORDER.filter((k) => by.get(k)!.length > 0).map((k) => ({ key: k, title: GROUP_TITLES[k], items: by.get(k)! }));
}
