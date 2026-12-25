/**
 * End-of-day tally: what a day's list came to, and the plain text Gary pastes into the contractor's portal.
 * Pure. This is a record of visits, not a bill: contract work is billed in the contractor's own portal, never by us.
 */
import { afterCis, money, type ContractRates } from './contract-pay';
import { JOB_TYPES, type JobType } from './route-day';
import { londonDate, londonParts } from './time';

export interface TallyStop {
  id: string;
  ref: string | null;
  address: string;
  jobType: JobType;
  status: 'todo' | 'later' | 'done' | 'no_access';
  /** In words ("No answer"), for no access only. */
  reason: string | null;
  finishedAt: Date | null;
  payPence: number | null;
}

export interface TallyGroup { jobType: JobType; label: string; done: number; pence: number }

export interface Tally {
  day: string;
  title: string;
  total: number;
  /** Finished ones in the order they were finished; not done in list order. */
  done: TallyStop[];
  noAccess: TallyStop[];
  notDone: TallyStop[];
  /** Done jobs by type; types with none done are left out. */
  groups: TallyGroup[];
  /** Null when there's no contract, or its rates haven't been typed in. */
  pay: { gross: number; cisRate: number; cis: number; net: number; noAccess: number } | null;
  /** There is a contract but nothing in its rates, so no money can be shown. */
  ratesMissing: boolean;
}

export const hasRates = (rates: ContractRates) => Object.values(rates).some((r) => r > 0);

const labelOf = (t: JobType) => JOB_TYPES.find(([k]) => k === t)?.[1] ?? 'Other';
const sumPay = (stops: TallyStop[]) => stops.reduce((sum, s) => sum + (s.payPence ?? 0), 0);

export function buildTally(input: { day: string; title: string; stops: TallyStop[]; contract: { cisRate: number; rates: ContractRates } | null }): Tally {
  const { day, title, stops, contract } = input;
  const finished = (status: 'done' | 'no_access') => stops.filter((s) => s.status === status).sort((a, b) => (a.finishedAt?.getTime() ?? 0) - (b.finishedAt?.getTime() ?? 0));
  const done = finished('done');
  const noAccess = finished('no_access');
  const priced = !!contract && hasRates(contract.rates);
  const gross = sumPay(done) + sumPay(noAccess);
  return {
    day, title, total: stops.length, done, noAccess,
    notDone: stops.filter((s) => s.status === 'todo' || s.status === 'later'),
    groups: JOB_TYPES.map(([jobType, label]) => {
      const of = done.filter((s) => s.jobType === jobType);
      return { jobType, label, done: of.length, pence: sumPay(of) };
    }).filter((g) => g.done > 0),
    pay: priced ? { gross, cisRate: contract.cisRate, ...afterCis(gross, contract.cisRate), noAccess: sumPay(noAccess) } : null,
    ratesMissing: !!contract && !priced,
  };
}

const two = (n: number) => String(n).padStart(2, '0');
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');

/** "13:18", or "25 Dec 09:10" if it was finished on a different day from the list's. */
export function finishedText(at: Date | null, day: string): string {
  if (!at) return '';
  const mins = londonParts(at).minutes;
  const time = `${two(Math.floor(mins / 60))}:${two(mins % 60)}`;
  const on = londonDate(at);
  return on === day ? time : `${new Date(`${on}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ${time}`;
}

/**
 * The text "Copy for the portal" puts on the clipboard. We haven't seen the contractor's real portal, so the whole
 * layout lives in this one function: change the lines here and nothing else needs to move.
 */
export function portalText(t: Tally): string {
  const line = (s: TallyStop, result: string) =>
    [s.ref, s.address, labelOf(s.jobType), [result, finishedText(s.finishedAt, t.day)].filter(Boolean).join(' '), s.reason].filter(Boolean).join(' - ');
  const section = (heading: string, stops: TallyStop[], result: string) =>
    (stops.length ? [`${heading} (${stops.length})`, ...stops.map((s) => line(s, result)), ''] : []);
  const totals = [
    `Done: ${t.done.length}`,
    ...(t.pay || t.groups.length > 1 ? t.groups.map((g) => `${g.label}: ${g.done}${t.pay ? `, ${money(g.pence)}` : ''}`) : []),
    `No access: ${t.noAccess.length}${t.pay?.noAccess ? `, ${money(t.pay.noAccess)}` : ''}`,
    `Not done: ${t.notDone.length}`,
    ...(t.pay
      ? t.pay.cisRate
        ? [`Total before CIS: ${money(t.pay.gross)}`, `CIS ${t.pay.cisRate}%: ${money(t.pay.cis)}`, `Total after CIS: ${money(t.pay.net)}`]
        : [`Total: ${money(t.pay.gross)} (no CIS taken)`]
      : []),
  ];
  return [
    [longDay(t.day), t.title].filter(Boolean).join(' - '), '',
    ...section('DONE', t.done, 'Done'),
    ...section('NO ACCESS', t.noAccess, 'No access'),
    ...section('NOT DONE', t.notDone, 'Not done'),
    'TOTALS', ...totals,
  ].join('\n');
}
