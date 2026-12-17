/**
 * Demo data for next year's visits (SR1–SR5): about 40 fictional customers around Lee, Eltham, Blackheath, Lewisham
 * and Catford, each with last year's gas safety or service record, so next year's visits are pencilled in over the
 * coming weeks – and, with no fixed service days, they group up by area on their own. Then the offer texts are run as if over the last nine days, so the demo shows every state: booked,
 * offered, nudged, choosing another day, not answered – plus a letting agent and a landlord whose properties go
 * on the same day. Everything goes through the real code (records, pencilling, offers, replies).
 *
 * All names and phone numbers are made up (07700 900 4xx is a drama number range). The postcodes are real ones
 * the demo map already knows (src/providers/geo/fake.ts), so pins land in the right streets with GEO=live too.
 */
import type { Db } from './client';
import { withTenant } from './client';
import { bookings, certReminders, documents, type Engineer } from './schema';
import { eq } from 'drizzle-orm';
import { blankAppliance, type GasSafetyRecord } from '@/domain/gsr';
import { addDays } from '@/domain/rebook';
import { fixedClock, londonDate, type Clock } from '@/domain/time';
import { getProviders } from '@/providers';
import { addProperty, createCustomer, listProperties } from '@/server/customers';
import { startRecord, updateRecord } from '@/server/certificates';
import { pencilInNextVisit } from '@/server/rebook';
import { answerRoundOffer, nudgeRoundOffers, sendRoundOffers } from '@/server/round-offers';

type Kind = 'service' | 'landlord';
/** One property: who, where, and how many days from today its visit should fall (roughly – nearby visits already in the diary decide). */
interface Home { first: string; last: string; phone: string; street: string; postcode: string; kind: Kind; inDays: number; make: string; model: string }

const H = (first: string, last: string, n: number, street: string, postcode: string, inDays: number, make = 'Worcester Bosch', model = 'Greenstar 30i', kind: Kind = 'service'): Home =>
  ({ first, last, phone: `07700 900${String(400 + n).padStart(3, '0')}`, street, postcode, kind, inDays, make, model });

/** Homeowners with a boiler service each year, in Lee (SE12), Eltham (SE9), Blackheath (SE3), Lewisham (SE13) and Catford (SE6). */
const HOMES: Home[] = [
  // Lee – SE12
  H('Margaret', 'Doyle', 1, '14 Burnt Ash Hill', 'SE12 0AA', 4, 'Vaillant', 'ecoTEC plus 832'),
  H('Ravi', 'Chandran', 2, '3 Lee Park', 'SE12 8AJ', 5),
  H('Sophie', 'Barker', 3, '27 Manor Lane', 'SE12 8LH', 6, 'Ideal', 'Logic Combi 30'),
  H('Tom', 'Okonjo', 4, '9 Taunton Road', 'SE12 8LJ', 11),
  H('Helen', 'Marsh', 5, '41 Effingham Road', 'SE12 8LX', 12, 'Baxi', '600 Combi'),
  H('Kwame', 'Asante', 6, '6 Leyland Road', 'SE12 8NT', 13),
  H('Jean', 'Fowler', 7, '18 Southbrook Road', 'SE12 8QF', 18, 'Vaillant', 'ecoTEC pro 28'),
  H('Priya', 'Nair', 8, '52 Burnt Ash Road', 'SE12 0AB', 19),
  H('Colin', 'Reeves', 9, '5 Ronver Road', 'SE12 0PS', 25, 'Ideal', 'Vogue C32'),
  H('Agnieszka', 'Nowak', 10, '33 Micheldever Road', 'SE12 0TL', 26),
  H('Brian', 'Sutton', 11, '12 Baring Road', 'SE12 9BT', 32, 'Baxi', '800 Combi'),
  H('Fiona', 'Gallagher', 12, '7 Pitfold Road', 'SE12 9JD', 33),
  H('Dev', 'Mistry', 13, '20 Grove Park Road', 'SE12 9QR', 39, 'Vaillant', 'ecoTEC plus 825'),
  // Eltham – SE9
  H('Patricia', 'Hughes', 14, '8 Westmount Road', 'SE9 1QP', 4),
  H('Samuel', 'Adeyemi', 15, '61 Court Road', 'SE9 4AB', 11, 'Ideal', 'Logic Max 30'),
  H('Linda', 'Carter', 16, '19 Well Hall Road', 'SE9 6TU', 18),
  H('Gary', 'Whitlock', 17, '4 Glenesk Road', 'SE9 1QP', 25, 'Viessmann', 'Vitodens 100-W'),
  H('Joan', 'Pearce', 18, '30 Footscray Road', 'SE9 4AB', 32),
  // Blackheath – SE3
  H('Edward', 'Lyle', 19, '2 Lee Terrace', 'SE3 9RW', 5, 'Vaillant', 'ecoTEC exclusive'),
  H('Isabel', 'Ward', 20, '15 Shooters Hill Road', 'SE3 7AA', 12),
  H('Arjun', 'Kapoor', 21, '9 Lee Road', 'SE3 9RW', 19, 'Worcester Bosch', 'Greenstar 8000'),
  H('Clare', 'Duffy', 22, '44 Kidbrooke Park Road', 'SE3 7AA', 26),
  // Lewisham – SE13
  H('Ola', 'Bankole', 23, '11 Hither Green Lane', 'SE13 5AA', 6),
  H('Martin', 'Gee', 24, '72 Ladywell Road', 'SE13 7DS', 6, 'Baxi', 'Duo-tec 28'),
  H('Rosa', 'Lindqvist', 25, '3 Wellmeadow Road', 'SE13 6RH', 13),
  H('Hannah', 'Brook', 26, '25 Brownhill Road', 'SE13 6EN', 20, 'Ideal', 'Logic Combi 35'),
  H('Yusuf', 'Hassan', 27, '8 Fernbrook Road', 'SE13 5BS', 27),
  // Catford – SE6
  H('Diane', 'Foster', 28, '16 Bromley Road', 'SE6 2AA', 6, 'Vaillant', 'ecoTEC plus 832'),
  H('Neil', 'Thompson', 29, '40 Rushey Green', 'SE6 1AA', 13),
  H('Grace', 'Mensah', 30, '5 Bellingham Road', 'SE6 1QL', 20),
  H('Peter', 'Quinn', 31, '22 Canadian Avenue', 'SE6 2AA', 34, 'Baxi', '600 Combi'),
  // Brockley – SE4: on her own (no one else nearby), so her visit stays on its own day and is always a fresh offer.
  H('Bea', 'Holloway', 32, '14 Harefield Road', 'SE4 1AB', 32),
];

/** A letting agent (one phone, one text) with five flats in Lewisham, all due within a few weeks of each other. */
const AGENT = { company: 'Harbour Homes Lettings', phone: '07700 900450', address: '1 Lewis Grove, London SE13 6BG', inDays: 13,
  flats: [['Flat 1, 18 Hither Green Lane', 'SE13 6EP'], ['Flat 2, 18 Hither Green Lane', 'SE13 6EP'], ['Flat 3, 18 Hither Green Lane', 'SE13 6EP'], ['4 Nightingale Grove', 'SE13 5HZ'], ['12 Wellmeadow Road', 'SE13 6RH']] as const };
/** A private landlord with three houses in Lee. */
const LANDLORD = { first: 'Dele', last: 'Okafor', phone: '07700 900451', address: '9 Upwood Road, London SE12 8AA', inDays: 20,
  houses: [['31 Taunton Road', 'SE12 8LJ'], ['17 Effingham Road', 'SE12 8LX'], ['2 Leyland Road', 'SE12 8NT']] as const };

const ink = [[[0.1, 0.4], [0.3, 0.2], [0.5, 0.5], [0.8, 0.3]]] as [number, number][][];
const boiler = (make: string, model: string, landlord: boolean) => ({
  ...blankAppliance(), location: 'Kitchen', type: 'Combi boiler', make, model, flueType: 'Room sealed', pressureMbar: '20', co: '9', co2: '8.9', ratio: '0.0010',
  inspected: 'yes' as const, safetyDeviceCorrect: 'yes' as const, ventilationSatisfactory: 'yes' as const, flueVisual: 'pass' as const, flueFlow: 'pass' as const,
  serviced: 'yes' as const, safeToUse: 'yes' as const, ...(landlord ? { landlordsAppliance: 'yes' as const } : {}),
});

/** Last year's check date so next year's visit lands about `inDays` from today (gas safety: due a year on; service: 51 weeks on). */
const checkDateFor = (today: string, kind: Kind, inDays: number) => addDays(today, inDays - (kind === 'landlord' ? 365 : 357));
const at = (iso: string, hhmm = '10:00') => fixedClock(`${iso}T${hhmm}:00Z`);

async function sentRecord(db: Db, eng: Engineer, o: { customerId: string; propertyId: string; kind: Kind; checkDate: string; landlordAddress?: string; make: string; model: string }): Promise<string> {
  const clock = at(o.checkDate, '11:20');
  const d = await startRecord(db, eng, { customerId: o.customerId, propertyId: o.propertyId, kind: o.kind }, clock);
  await updateRecord(db, eng, d.id, (r: GasSafetyRecord) => {
    r.checkDate = o.checkDate;
    if (o.landlordAddress) r.landlordAddress = o.landlordAddress;
    r.appliances = [boiler(o.make, o.model, o.kind === 'landlord')];
    if (o.kind === 'service') r.service = { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' };
    else r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no';
    r.engineerSignature = ink;
  });
  const sentAt = clock.now();
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({ status: 'sent', sentAt, createdAt: sentAt }).where(eq(documents.id, d.id)));
  await pencilInNextVisit(db, eng, d.id, clock);
  return d.id;
}

/** Load the rounds demo data. Returns how many records were made. `now` is for tests. */
export async function seedRounds(db: Db, gary: Engineer, now: Date = new Date()): Promise<number> {
  const today = londonDate(now);
  let made = 0;

  for (const h of HOMES) {
    const c = await createCustomer(db, gary, { firstName: h.first, surname: h.last, phone: h.phone, billingAddress: h.street, billingTown: 'London', billingPostcode: h.postcode },
      { property: { address: '', sameAsCustomer: true } });
    const [prop] = await listProperties(db, gary.id, c.id);
    await sentRecord(db, gary, { customerId: c.id, propertyId: prop.id, kind: h.kind, checkDate: checkDateFor(today, h.kind, h.inDays), make: h.make, model: h.model });
    made++;
  }

  const agent = await createCustomer(db, gary, { kind: 'agent', companyName: AGENT.company, phone: AGENT.phone, billingAddress: AGENT.address });
  for (const [i, [street, pc]] of AGENT.flats.entries()) {
    const prop = await addProperty(db, gary, agent.id, { address: street, town: 'London', postcode: pc, rented: true });
    await sentRecord(db, gary, { customerId: agent.id, propertyId: prop.id, kind: 'landlord', landlordAddress: AGENT.address, checkDate: checkDateFor(today, 'landlord', AGENT.inDays + i), make: 'Ideal', model: 'Logic Combi 24' });
    made++;
  }

  const landlord = await createCustomer(db, gary, { kind: 'landlord', firstName: LANDLORD.first, surname: LANDLORD.last, phone: LANDLORD.phone, billingAddress: LANDLORD.address });
  for (const [i, [street, pc]] of LANDLORD.houses.entries()) {
    const prop = await addProperty(db, gary, landlord.id, { address: street, town: 'London', postcode: pc, rented: true });
    await sentRecord(db, gary, { customerId: landlord.id, propertyId: prop.id, kind: 'landlord', landlordAddress: LANDLORD.address, checkDate: checkDateFor(today, 'landlord', LANDLORD.inDays + i * 2), make: 'Baxi', model: '600 Combi' });
    made++;
  }

  // The last nine days of texts, run through the real offer code.
  const p = getProviders(db);
  const day = (n: number, hhmm = '10:00'): Clock => at(addDays(today, n), hhmm);
  await sendRoundOffers(db, p, gary, day(-9));
  // Most say YES within a day or two (the agent's one YES books all five flats). A few never answer, one asks for another day,
  // and one only answers after the nudge.
  const silent = new Set(['405', '410', '416', '421', '427', '451'].map((n) => `+447700900${n}`));
  const later = new Set(['+447700900424', '+447700900403']);
  const offered = await withTenant(db, gary.id, (tx) => tx.select({ phone: certReminders.phone }).from(certReminders).where(eq(certReminders.status, 'offered')));
  const yes = [...new Set(offered.map((r) => r.phone))].filter((ph) => !silent.has(ph) && !later.has(ph));
  for (const [i, phone] of yes.entries()) await answerRoundOffer(db, p, gary, phone, 'YES', `SMdemo${i}`, day(-8 + (i % 3), '18:30'));
  await answerRoundOffer(db, p, gary, '+447700900424', 'Other', 'SMdemoOther', day(-7, '12:05'));
  // No reply → one nudge, then "Not answered".
  await nudgeRoundOffers(db, p, gary, day(-5));
  await answerRoundOffer(db, p, gary, '+447700900403', 'YES', 'SMdemoNudged', day(-4, '08:15'));
  await nudgeRoundOffers(db, p, gary, day(-1));
  // Yesterday's batch: fresh offers still waiting for an answer.
  await sendRoundOffers(db, p, gary, day(-1));
  return made;
}

/** For tests: how many visits are booked / pencilled. */
export async function roundsSummary(db: Db, gary: Engineer) {
  const rows = await withTenant(db, gary.id, (tx) => tx.select({ status: bookings.status }).from(bookings));
  return { booked: rows.filter((r) => r.status === 'booked').length, pencilled: rows.filter((r) => r.status === 'pencilled').length };
}
