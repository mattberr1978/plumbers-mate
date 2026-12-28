/**
 * SR3: one day's round – the stops in visiting order with a map point each, the drive between them, the total,
 * and "Tidy the order" (re-orders the visits not yet offered to customers). Map points and road minutes come from
 * src/server/geo.ts; the maths is src/domain/route.ts. SR5: the leg times and the map line come from one road route
 * for the day (dashed straight line and estimates when there's no road data), with London traffic added.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, certReminders, documents, enquiries, type Engineer } from '@/db/schema';
import { bookingWindow, dayLabel, slotWord } from '@/domain/booking';
import { dueDate as dueDateOf } from '@/domain/gsr';
import { nextFreeTime, visitWindow, VISIT_MINUTES, type RecordKind } from '@/domain/rounds';
import { londonDate, londonParts } from '@/domain/time';
import { gsrFromContent } from '@/domain/gsr';
import { callLink, directionsLink } from '@/domain/phone-apps';
import { bestOrder, DEFAULT_TRAFFIC_FACTOR, estimateMinutes, estimateMinutesAt, isLondon, routeLegs, spread, trafficMinutes, type Point } from '@/domain/route';
import { outcodeOf } from '@/domain/rounds';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { wholePostcode } from './addresses';
import { isFeatureOn } from './features';
import { dayRoute, minutesGrid, pointsFor, SAME_POSTCODE_MINUTES } from './geo';
import { roundsOf } from './rounds';
import { propertiesWord } from '@/domain/visit';
import { landlordVisitsOn } from './visit';
import { offerVisitNow } from './round-offers';

/** Assumed: "Tidy the order" only shows when it saves at least this many minutes of driving. */
export const TIDY_MIN_SAVING = 10;
/** Offers out to the customer: those visits keep their day and time. */
const OFFERED = ['sent', 'offered', 'choosing'] as const;

export interface RoundStop {
  n: number;
  bookingId: string;
  name: string;
  address: string;
  postcode: string | null;
  /** "9am", or "Morning" for slot bookings. */
  time: string | null;
  point: Point | null;
  /** Minutes from the stop before (home for the first); null when either end has no map point. */
  legMinutes: number | null;
  directionsUrl: string;
  callUrl: string | null;
  href: string;
  /** Pencilled in and not offered yet: "Tidy the order" can move it. */
  movable: boolean;
  /** AP2: the job's been marked Job complete. */
  done: boolean;
  /** C7: "4 properties" when several of a landlord's properties are on one visit. */
  many?: string | null;
}

export interface RoundDay {
  date: string;
  title: string;
  base: { postcode: string; point: Point | null };
  stops: RoundStop[];
  totalMinutes: number;
  estimated: boolean;
  complete: boolean;
  /** Minutes "Tidy the order" would save, when it's worth it (10 or more); otherwise null. */
  tidySaves: number | null;
  /** SR5: the line on the map – along the roads (`road`), or straight between the pins when there's no road data. */
  line: { coords: [number, number][]; road: boolean } | null;
  /** AP2: "4:30pm" – the last job's end plus the drive home; null when that can't be worked out. */
  homeBy: string | null;
}

const hhmm = (d: Date) => { const m = londonParts(d).minutes; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const FULL_POSTCODE = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/g;
const postcodeIn = (text: string) => wholePostcode((text ?? '').toUpperCase().match(FULL_POSTCODE)?.pop() ?? '');

/** "Tue 22 Dec · Lee & Eltham": the areas that day's stops are in. */
export async function dayTitle(p: Pick<Providers, 'postcodes'>, _eng: Engineer, date: string, stopOutcodes: string[]): Promise<string> {
  const outcodes = [...new Set(stopOutcodes)];
  const names: string[] = [];
  for (const oc of outcodes) {
    const name = (await p.postcodes.lookup(oc).catch(() => null))?.areaName ?? oc;
    if (!names.includes(name)) names.push(name);
  }
  return [dayLabel(date), names.join(' & ')].filter(Boolean).join(' · ');
}

interface Raw { many?: string | null; bookingId: string; name: string; address: string; postcode: string | null; time: string | null; exactTime: string | null; phone: string | null; href: string; movable: boolean; done: boolean; endAt: Date }

/** That day's visits and jobs (booked and pencilled in), in booked-time order. */
async function visitsOn(db: Db, eng: Engineer, date: string): Promise<Raw[]> {
  const several = landlordVisitsOn(eng);
  return withTenant(db, eng.id, async (tx) => {
    const rows = await tx.select({ b: bookings, e: enquiries, d: documents }).from(bookings)
      .leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .leftJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.bookedDate, date), inArray(bookings.status, ['booked', 'pencilled'])))
      .orderBy(bookings.startAt, bookings.createdAt);
    const docIds = rows.flatMap((r) => (r.d ? [r.d.id] : []));
    const offered = docIds.length
      ? (await tx.select({ id: certReminders.documentId }).from(certReminders).where(and(inArray(certReminders.documentId, docIds), inArray(certReminders.status, [...OFFERED])))).map((r) => r.id)
      : [];
    return rows.filter((r) => r.e || r.d).map(({ b, e, d }) => {
      const time = cap(slotWord(b.slot, b.exactTime));
      if (e) {
        const address = [e.address, e.postcode].filter(Boolean).join(', ') || e.areaName || '';
        return { many: several ? propertiesWord(b.extraProperties.length + 1) : null, bookingId: b.id, name: e.customerName ?? 'Customer', address, postcode: wholePostcode(e.postcode ?? '') ?? postcodeIn(e.address ?? ''), time, exactTime: b.exactTime, phone: e.customerPhone, href: `/inbox/${e.id}`, movable: false, done: e.status === 'done', endAt: b.endAt };
      }
      const address = (gsrFromContent(d!.content)?.propertyAddress || d!.propertyAddress || '').trim();
      return {
        bookingId: b.id, name: d!.customerName, address, postcode: postcodeIn(address), time, exactTime: b.exactTime, phone: d!.customerPhone, href: `/inbox/visit/${b.id}`,
        movable: b.status === 'pencilled' && b.slot === 'exact' && !!b.exactTime && !offered.includes(d!.id),
        done: false, endAt: b.endAt,
      };
    });
  });
}

type Node = { i: number; postcode: string; point: Point };
const londonLeg = (a: Node, b: Node) => isLondon(a.postcode) || isLondon(b.postcode);
/** SR5: London traffic for this engineer (Assumed 1.3 unless changed on Your days). */
const trafficOf = (eng: Engineer) => roundsOf(eng).trafficFactor ?? DEFAULT_TRAFFIC_FACTOR;

/**
 * Map points for home and each stop (same-postcode pins nudged apart), and the minutes between every pair of mapped
 * ones (for "Tidy the order"), London traffic added.
 */
async function layout(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, raw: Raw[]) {
  const basePc = wholePostcode(eng.basePostcode) ?? eng.basePostcode;
  const pts = await pointsFor(db, p, [basePc, ...raw.flatMap((r) => (r.postcode ? [r.postcode] : []))]);
  const basePoint = pts.get(basePc) ?? null;
  // Node 0 = home; then each stop that has a point.
  const nodes: Node[] = basePoint ? [{ i: -1, postcode: basePc, point: basePoint }] : [];
  raw.forEach((r, i) => { const pt = r.postcode ? pts.get(r.postcode) : undefined; if (pt && basePoint) nodes.push({ i, postcode: r.postcode!, point: pt }); });
  const factor = trafficOf(eng);
  const { grid: rawGrid, estimated } = nodes.length > 1 ? await minutesGrid(db, p, nodes) : { grid: [] as (number | null)[][], estimated: false };
  const grid = rawGrid.map((row, a) => row.map((m, b) => (m === null ? null : trafficMinutes(m, londonLeg(nodes[a], nodes[b]), factor))));
  const shown = spread([...(basePoint ? [basePoint] : []), ...raw.map((r) => (r.postcode ? pts.get(r.postcode) ?? null : null)).filter((x): x is Point => !!x)]);
  let k = basePoint ? 1 : 0;
  const stopPoints = raw.map((r) => (r.postcode && pts.get(r.postcode) ? shown[k++] : null));
  return { basePc, basePoint, nodes, grid, estimated, stopPoints };
}

/**
 * SR5: the minutes for each leg in visiting order (nodes[k-1] → nodes[k]) and the map line. One road route for the
 * whole day, or – with no road data for every leg – estimates (slower in London) and a straight line. Traffic added.
 */
async function dayLegs(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, nodes: Node[]) {
  if (nodes.length < 2) return { legs: [] as number[], estimated: false, line: null };
  const factor = trafficOf(eng);
  const route = await dayRoute(db, p, nodes);
  const legs = nodes.slice(1).map((b, k) => {
    const a = nodes[k];
    const m = route ? route.legMinutes[k] : a.postcode === b.postcode ? SAME_POSTCODE_MINUTES : estimateMinutesAt(a.point, b.point, londonLeg(a, b));
    return trafficMinutes(m, londonLeg(a, b), factor);
  });
  const line = route
    ? { coords: route.line, road: true }
    : { coords: nodes.map((nd) => [nd.point.lng, nd.point.lat] as [number, number]), road: false };
  return { legs, estimated: !route, line };
}

/** The better order for the mapped stops (home fixed first, booked/offered visits fixed in place). */
function tidyPlan(raw: Raw[], nodes: { i: number }[], grid: (number | null)[][]) {
  if (nodes.length < 3) return null;
  const locked = new Set(nodes.flatMap((nd, k) => (k > 0 && !raw[nd.i].movable ? [k] : [])));
  const now = [...nodes.keys()];
  const order = bestOrder(grid, locked);
  const saved = routeLegs(now, grid, false).total - routeLegs(order, grid, false).total;
  return { order, saved };
}

/** One round day, ready for the day page. */
export async function roundDay(db: Db, p: Pick<Providers, 'geo' | 'postcodes'>, eng: Engineer, date: string, _clock: Clock): Promise<RoundDay> {
  void _clock;
  const raw = await visitsOn(db, eng, date);
  const { basePc, basePoint, nodes, grid, stopPoints } = await layout(db, p, eng, raw);
  const { legs, estimated, line } = await dayLegs(db, p, eng, nodes);
  const nodeOf = new Map(nodes.map((nd, k) => [nd.i, k]));
  let total = 0;
  let complete = !!basePoint;
  const stops: RoundStop[] = raw.map((r, i) => {
    const k = nodeOf.get(i);
    const leg = k === undefined ? null : legs[k - 1] ?? null;
    if (leg === null) complete = false; else total += leg;
    return {
      n: i + 1, bookingId: r.bookingId, name: r.name, address: r.address, postcode: r.postcode, time: r.time, point: stopPoints[i], legMinutes: leg,
      directionsUrl: directionsLink(r.address || r.postcode || ''), callUrl: r.phone ? callLink(r.phone) : null, href: r.href, movable: r.movable, done: r.done, many: r.many,
    };
  });
  const plan = isFeatureOn(eng, 'serviceRounds') ? tidyPlan(raw, nodes, grid) : null;
  const title = await dayTitle(p, eng, date, raw.flatMap((r) => (r.postcode ? [outcodeOf(r.postcode) ?? ''] : [])).filter(Boolean));
  return {
    date, title, base: { postcode: basePc, point: basePoint }, stops, totalMinutes: total, estimated, complete: complete && raw.length > 0,
    tidySaves: plan && plan.saved >= TIDY_MIN_SAVING ? plan.saved : null, line, homeBy: homeBy(raw, nodeOf, grid),
  };
}

/** AP2: when Gary's home – the last job's end plus the drive from it back home (node 0), or null if either's unknown. */
function homeBy(raw: Raw[], nodeOf: Map<number, number>, grid: (number | null)[][]): string | null {
  const last = raw.length - 1;
  const k = nodeOf.get(last);
  const drive = k === undefined ? null : grid[k]?.[0] ?? null;
  if (drive === null) return null;
  return slotWord('exact', hhmm(new Date(raw[last].endAt.getTime() + drive * 60000)));
}

/** "Tidy the order": visits not yet offered swap times so the driving is shorter. Booked and offered ones stay put. */
export async function tidyOrder(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, date: string, clock: Clock): Promise<{ moved: number; savedMinutes: number }> {
  if (!isFeatureOn(eng, 'serviceRounds')) return { moved: 0, savedMinutes: 0 };
  const raw = await visitsOn(db, eng, date);
  const { nodes, grid } = await layout(db, p, eng, raw);
  const plan = tidyPlan(raw, nodes, grid);
  if (!plan || plan.saved < TIDY_MIN_SAVING) return { moved: 0, savedMinutes: 0 };
  // The movable visits' times, earliest first, handed out in the new order.
  const movablePositions = [...nodes.keys()].filter((k) => k > 0 && raw[nodes[k].i].movable);
  const times = movablePositions.map((k) => raw[nodes[k].i].exactTime!).sort();
  const now = clock.now();
  let moved = 0;
  await withTenant(db, eng.id, async (tx) => {
    let t = 0;
    for (let pos = 1; pos < plan.order.length; pos++) {
      const r = raw[nodes[plan.order[pos]].i];
      if (!r.movable) continue;
      const time = times[t++];
      if (time === r.exactTime) continue;
      const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
      await tx.update(bookings).set({ exactTime: time, startAt: start, endAt: end, updatedAt: now }).where(and(eq(bookings.id, r.bookingId), eq(bookings.status, 'pencilled')));
      moved++;
    }
  });
  return { moved, savedMinutes: plan.saved };
}

/** Assumed: "Fill this day" lists at most this many nearby customers (the nearest ones). */
export const FILL_LIST_MAX = 10;
/** How far (estimated drive) from a stop already on the day a customer can be and still be offered for it. */
export const FILL_NEAR_MINUTES = 15;

export interface FillCandidate { documentId: string; name: string; address: string; outcode: string; dueDate: string; minutesFromNearestStop: number | null }

const RECORD_TYPES: RecordKind[] = ['gas_safety_record', 'service_record'];

/** How many more visits fit on that day. */
async function gapsOn(db: Db, eng: Engineer, date: string): Promise<{ gaps: number; raw: Raw[] }> {
  const raw = await visitsOn(db, eng, date);
  return { gaps: Math.max(0, roundsOf(eng).perDay - raw.length), raw };
}

/**
 * SR3 "Fill this day": customers whose next visit could be on this day (inside its window), not booked and never
 * offered, within FILL_NEAR_MINUTES of a stop already on the day (or in the same district), nearest first. Organic:
 * the day grows around what's on it. Empty when the day is empty, full or past.
 */
export async function fillCandidates(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, date: string, clock: Clock): Promise<FillCandidate[]> {
  if (!isFeatureOn(eng, 'serviceRounds') || date <= londonDate(clock.now())) return [];
  const { gaps, raw } = await gapsOn(db, eng, date);
  if (!gaps || !raw.length) return [];
  const areas = [...new Set(raw.flatMap((r) => { const oc = r.postcode ? outcodeOf(r.postcode) : null; return oc ? [oc] : []; }))];
  const { docs, taken, asked } = await withTenant(db, eng.id, async (tx) => ({
    docs: await tx.select().from(documents).where(and(inArray(documents.type, RECORD_TYPES), inArray(documents.status, ['sent', 'paid']))),
    taken: await tx.select({ id: bookings.documentId, status: bookings.status, date: bookings.bookedDate }).from(bookings).where(inArray(bookings.status, ['booked', 'pencilled'])),
    asked: (await tx.select({ id: certReminders.documentId }).from(certReminders)).map((r) => r.id),
  }));
  // The newest record for each property only.
  const newest = new Map<string, { d: typeof docs[number]; checkDate: string; address: string }>();
  for (const d of docs) {
    const r = gsrFromContent(d.content);
    const address = (r?.propertyAddress || d.propertyAddress || '').trim();
    if (!r || !address) continue;
    const key = address.toLowerCase().replace(/\s+/g, ' ');
    const had = newest.get(key);
    if (!had || had.checkDate < r.checkDate) newest.set(key, { d, checkDate: r.checkDate, address });
  }
  const list: (Omit<FillCandidate, 'minutesFromNearestStop'> & { postcode: string | null })[] = [];
  for (const { d, address } of newest.values()) {
    const r = gsrFromContent(d.content)!;
    const oc = outcodeOf(address);
    if (!oc || asked.includes(d.id)) continue;
    if (taken.some((b) => b.id === d.id && (b.status === 'booked' || b.date === date))) continue;
    const due = dueDateOf(r);
    const win = visitWindow(d.type as RecordKind, r.checkDate, due);
    if (date < win.earliest || date > win.latest) continue;
    list.push({ documentId: d.id, name: d.customerName, address, outcode: oc, dueDate: due ?? win.latest, postcode: postcodeIn(address) });
  }
  if (!list.length) return [];
  const stopPcs = raw.flatMap((r) => (r.postcode ? [r.postcode] : []));
  const pts = await pointsFor(db, p, [...stopPcs, ...list.flatMap((c) => (c.postcode ? [c.postcode] : []))]);
  const stopPts = stopPcs.flatMap((pc) => (pts.get(pc) ? [pts.get(pc)!] : []));
  const out = list.map(({ postcode, ...c }) => {
    const pt = postcode ? pts.get(postcode) : undefined;
    return { ...c, minutesFromNearestStop: pt && stopPts.length ? Math.min(...stopPts.map((s) => estimateMinutes(s, pt))) : null };
  });
  return out.filter((c) => areas.includes(c.outcode) || (c.minutesFromNearestStop ?? 999) <= FILL_NEAR_MINUTES).sort((a, b) => (a.minutesFromNearestStop ?? 999) - (b.minutesFromNearestStop ?? 999) || a.dueDate.localeCompare(b.dueDate)).slice(0, FILL_LIST_MAX);
}

/**
 * SR3 "Fill this day": put each picked customer's next visit on this day at the next free time (moving the visit
 * already pencilled in, or pencilling one in) and send the SR2 offer text now. A landlord's properties share one text.
 * Never more than the day's gaps. Returns how many visits were put on the day.
 */
export async function fillDay(db: Db, p: Providers, eng: Engineer, date: string, documentIds: string[], clock: Clock): Promise<number> {
  const allowed = new Set((await fillCandidates(db, p, eng, date, clock)).map((c) => c.documentId));
  const picked = [...new Set(documentIds)].filter((id) => allowed.has(id));
  if (!picked.length) return 0;
  const r = roundsOf(eng);
  const now = clock.now();
  const placed: string[] = [];
  await withTenant(db, eng.id, async (tx) => {
    for (const documentId of picked) {
      const onDay = await tx.select().from(bookings).where(and(eq(bookings.bookedDate, date), inArray(bookings.status, ['booked', 'pencilled'])));
      const taken = onDay.map((b) => ({ date, time: b.exactTime ?? hhmm(b.startAt), minutes: Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000) || VISIT_MINUTES }));
      const time = nextFreeTime(r, date, taken);
      if (!time) break;
      const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
      const [had] = await tx.select().from(bookings).where(and(eq(bookings.documentId, documentId), eq(bookings.status, 'pencilled'))).orderBy(bookings.startAt).limit(1);
      if (had) {
        await tx.update(bookings).set({ bookedDate: date, slot: 'exact', exactTime: time, startAt: start, endAt: end, updatedAt: now }).where(eq(bookings.id, had.id));
        placed.push(had.id);
      } else {
        const [row] = await tx.insert(bookings).values({ engineerId: eng.id, enquiryId: null, documentId, status: 'pencilled', bookedDate: date, slot: 'exact', exactTime: time, startAt: start, endAt: end, createdAt: now, updatedAt: now }).returning();
        placed.push(row.id);
      }
    }
  });
  for (const id of placed) await offerVisitNow(db, p, eng, id, clock);
  return placed.length;
}
