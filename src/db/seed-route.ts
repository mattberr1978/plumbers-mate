/**
 * Demo data for Route day (RD): a contractor's list for one day in South-West London – 28 addresses, AM (9–1) and
 * PM (1–6), like the lists Gary used to be sent. A few are already finished so the screen shows a day under way.
 * All addresses and job numbers are made up; the postcodes sit in real districts so the map puts them in the
 * right part of town.
 */
import type { Db } from './client';
import type { Engineer } from './schema';
import { fixedClock, londonDate } from '@/domain/time';
import { createRouteDay, markStop, runView } from '@/server/route-day';
import { recordPayment, saveContract } from '@/server/contracts';
import { addDays } from '@/domain/rebook';
import { weekStart } from '@/domain/contract-pay';
import { isFeatureOn } from '@/server/features';
import { getProviders } from '@/providers';

export const DEMO_ROUTE_LIST = `Job No,Address,Postcode,Appointment
MR40211,"14 Midmoor Road, Balham",SW12 0EN,AM 9-1
MR40212,"3 Ramsden Road, Balham",SW12 8QX,PM 1-6
MR40213,"22 Nightingale Lane, Balham",SW12 8TB,AM 9-1
MR40214,"Flat 2, 40 Bedford Hill, Balham",SW12 9RG,AM 9-1
MR40215,"9 Balham Park Road",SW12 8DT,PM 1-6
MR40216,"61 Cavendish Road, Balham",SW12 0BL,AM 9-1
MR40217,"5 Elms Road, Clapham",SW4 9ER,PM 1-6
MR40218,"7 Abbeville Road, Clapham",SW4 9LA,AM 9-1
MR40219,"18 Narbonne Avenue, Clapham",SW4 9JS,PM 1-6
MR40220,"2 Kings Avenue, Clapham",SW4 8BQ,AM 9-1
MR40221,"33 Mitcham Road, Tooting",SW17 9PB,AM 9-1
MR40222,"12 Fishponds Road, Tooting",SW17 7LF,PM 1-6
MR40223,"Flat 5, 80 Upper Tooting Road",SW17 7PB,AM 9-1
MR40224,"4 Ritherdon Road, Tooting",SW17 8QD,PM 1-6
MR40225,"27 Brudenell Road, Tooting",SW17 8DA,PM 1-6
MR40226,"15 Franciscan Road, Tooting",SW17 8DZ,AM 9-1
MR40227,"8 Streatham High Road",SW16 1DB,AM 9-1
MR40228,"44 Ellora Road, Streatham",SW16 6JF,AM 9-1
MR40229,"6 Woodbourne Avenue, Streatham",SW16 1UU,PM 1-6
MR40230,"19 Mitcham Lane, Streatham",SW16 6NG,PM 1-6
MR40231,"3 Gleneldon Road, Streatham",SW16 2AX,AM 9-1
MR40232,"50 Earlsfield Road, Wandsworth",SW18 3DN,PM 1-6
MR40233,"11 Magdalen Road, Wandsworth",SW18 3NP,AM 9-1
MR40234,"Flat 1, 7 Garratt Lane, Wandsworth",SW18 4AQ,PM 1-6
MR40235,"23 Trinity Road, Wandsworth",SW18 3SJ,PM 1-6
MR40236,"16 Heathfield Road, Wandsworth",SW18 2PH,AM 9-1
MR40237,"2 Ravenslea Road, Balham",SW12 8RT,PM 1-6
MR40238,"28 Thurleigh Road, Balham",SW12 8UD,AM 9-1
`;

/** Load the demo route day, with the first few stops already finished. */
/** CW: last week's short list for the same (made-up) contractor – all done but one no access at an address that's on today's list too. */
const LAST_WEEK_LIST = `Job No,Address,Postcode,Appointment
MR40101,"22 Nightingale Lane, Balham",SW12 8TB,AM 9-1
MR40102,"7 Rowfant Road, Balham",SW17 7AS,AM 9-1
MR40103,"18 Ritherdon Road, Tooting",SW17 8QD,PM 1-6
MR40104,"40 Boundaries Road, Balham",SW12 8EX,PM 1-6`;

export async function seedRoute(db: Db, gary: Engineer, now: Date = new Date()): Promise<string> {
  const p = getProviders(db);
  const today = londonDate(now);
  // CW: the lists come from a made-up heating contractor working for a council: £24 an LGSR, £61.50 a repair, CIS 20%.
  const contract = isFeatureOn(gary, 'contractWork')
    ? await saveContract(db, gary, { name: 'Meridian Heating (demo)', cisRate: 20, rates: { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 } })
    : null;
  if (contract) {
    // Two weeks ago: paid right. Last week: paid £24 short (one LGSR missed off the remittance).
    for (const [back, paidBack, short] of [[14, 6, 0], [7, -1, 2400]] as const) {
      const d = addDays(today, -back);
      const old = await createRouteDay(db, gary, { text: LAST_WEEK_LIST, startPostcode: gary.basePostcode, day: d, contractId: contract.id, title: 'Balham & Tooting' }, fixedClock(`${d}T08:00:00Z`));
      const v = (await runView(db, p, gary, old.id, fixedClock(`${d}T09:00:00Z`)))!;
      let gross = 0;
      for (const s of v.stops) {
        const na = back === 7 && s.address.startsWith('22 Nightingale');
        await markStop(db, p, gary, s.id, { status: na ? 'no_access' : 'done', reason: na ? 'card_left' : null, note: na ? 'Card through the door' : null }, fixedClock(`${d}T11:00:00Z`));
        gross += na ? 0 : 2400;
      }
      const net = Math.round(gross * 0.8) - short;
      if (paidBack >= 0) await recordPayment(db, gary, contract, { weekStart: weekStart(d), amount: net, receivedOn: addDays(today, -paidBack), note: 'Remittance' });
      else await recordPayment(db, gary, contract, { weekStart: weekStart(d), amount: net, receivedOn: today, note: 'Remittance' });
    }
  }
  const day = await createRouteDay(db, gary, { text: DEMO_ROUTE_LIST, startPostcode: gary.basePostcode, day: today, title: 'Balham & Tooting', contractId: contract?.id ?? null }, fixedClock(now.toISOString()));
  // Work the first four in the suggested order as if it were the morning: three done, one no answer.
  const morning = (h: number, m: number) => fixedClock(`${londonDate(now)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  const steps: ['done' | 'no_access', number, number][] = [['done', 9, 20], ['done', 9, 45], ['no_access', 10, 5], ['done', 10, 30]];
  for (const [status, h, m] of steps) {
    const v = await runView(db, p, gary, day.id, morning(h, m - 1));
    if (!v?.next) break;
    await markStop(db, p, gary, v.next.id, { status, reason: status === 'no_access' ? 'card_left' : null, note: status === 'no_access' ? 'Card through the door, 10:05' : null }, morning(h, m));
  }
  return day.id;
}
