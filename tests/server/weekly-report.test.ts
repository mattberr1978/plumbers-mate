import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { callLogs, enquiries, messages, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock, lastWeekRange, isWeeklyReportDue } from '@/domain/time';
import { missedCallStats } from '@/server/metrics';
import { runWeeklyReport } from '@/server/weekly-report';
import { insertEngineer } from '../helpers';

// Monday 7 Dec 2026, 08:05 London (GMT). Last week = Mon 30 Nov 00:00 to Mon 7 Dec 00:00.
const MON = '2026-12-07T08:05:00Z';
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h, m));

let db: Db; let p: Providers; let eng: Engineer;
let n = 0;
async function setup(features: Record<string, boolean> = { weeklyReport: true }) {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { mobileNumber: '+447700900200', settings: { features } });
}
async function missed(o: { sid?: string; day?: number; live?: boolean; enquiry?: Partial<typeof enquiries.$inferInsert> | null; textBack?: boolean } = {}) {
  n++;
  const day = o.day ?? 3;
  let enquiryId: string | null = null;
  if (o.enquiry !== null) {
    const [e] = await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'missed_call', urgency: 5, phoneKind: 'mobile', installToken: `w${n}-${Math.random()}`, createdAt: at(day, 9), ...o.enquiry }).returning());
    enquiryId = e.id;
    if (o.textBack !== false) await withTenant(db, eng.id, (tx) => tx.insert(messages).values({ engineerId: eng.id, enquiryId, direction: 'out', kind: 'missed_call', toNumber: '+447700900111', fromNumber: eng.businessNumber, body: 'x', providerSid: `s${n}-${Math.random()}` }));
  }
  await withTenant(db, eng.id, (tx) => tx.insert(callLogs).values({ engineerId: eng.id, callSid: o.sid ?? `CA${n}${Math.random().toString(16).slice(2)}`, kind: 'inbound', answeredLive: o.live ?? false, enquiryId, createdAt: at(day, 9) }));
}
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.to === '+447700900200');

describe('time helpers', () => {
  it('last week runs Monday to Monday in London time', () => {
    const r = lastWeekRange(new Date(MON));
    expect(r.from.toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });
  it('across the clock change the range starts at London midnight', () => {
    const r = lastWeekRange(new Date('2026-04-06T09:00:00Z')); // Monday, BST
    expect(r.from.toISOString()).toBe('2026-03-29T23:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-04-05T23:00:00.000Z');
  });
  it('is due from 8am on a Monday, once', () => {
    expect(isWeeklyReportDue(new Date('2026-12-07T07:59:00Z'), null)).toBe(false);
    expect(isWeeklyReportDue(new Date(MON), null)).toBe(true);
    expect(isWeeklyReportDue(new Date(MON), new Date('2026-12-07T08:01:00Z'))).toBe(false);
    expect(isWeeklyReportDue(new Date(MON), new Date('2026-11-30T08:01:00Z'))).toBe(true);
    expect(isWeeklyReportDue(new Date('2026-12-08T09:00:00Z'), null)).toBe(false);
  });
});

describe('missed call counting', () => {
  beforeEach(() => setup());
  it('counts only real missed calls in the range', async () => {
    await missed({ enquiry: { jobType: 'install', callbackAt: at(3, 9, 30) } }); // 30 min, new boiler
    await missed({ enquiry: { jobType: 'no_heat', callbackAt: at(3, 9, 14) } }); // 14 min
    await missed({ enquiry: null }); // hung up, no text, no enquiry
    await missed({ enquiry: {}, textBack: false }); // enquiry but no text back
    await missed({ live: true, enquiry: null }); // answered, not missed
    await missed({ sid: 'CAsim_abc', enquiry: {} }); // simulator
    await missed({ day: 20, enquiry: {} }); // outside range
    const s = await missedCallStats(db, eng.id, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(s).toEqual({ missed: 4, textedBack: 2, enquiries: 3, newBoilers: 1, avgCallbackMinutes: 22 });
  });
  it('average is null when nobody has been called back', async () => {
    await missed({ enquiry: {} });
    const s = await missedCallStats(db, eng.id, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(s.avgCallbackMinutes).toBeNull();
  });
});

describe('Monday text', () => {
  it('sends one text with the numbers, once', async () => {
    await setup();
    await missed({ enquiry: { jobType: 'install', callbackAt: at(3, 9, 30) } });
    await missed({ enquiry: { callbackAt: at(3, 9, 14) } });
    await missed({ enquiry: null });
    expect(await runWeeklyReport(db, p, fixedClock(MON))).toBe(1);
    const [m] = await texts();
    expect(m.body).toMatch(/^Gary Gas: last week 3 calls you couldn.t answer, 2 got your text back, 2 became enquiries, 1 new boiler\. You called back in 22 min on average\. http/);
    expect(await runWeeklyReport(db, p, fixedClock('2026-12-07T09:05:00Z'))).toBe(0);
    expect(await texts()).toHaveLength(1);
  });
  it('says nothing when there were no missed calls, and does not send on Tuesday', async () => {
    await setup();
    expect(await runWeeklyReport(db, p, fixedClock(MON))).toBe(0);
    await missed({ enquiry: {} });
    expect(await runWeeklyReport(db, p, fixedClock('2026-12-08T09:00:00Z'))).toBe(0);
    expect(await texts()).toHaveLength(0);
  });
  it('flag off: nothing is sent', async () => {
    await setup({ weeklyReport: false });
    await missed({ enquiry: {} });
    expect(await runWeeklyReport(db, p, fixedClock(MON))).toBe(0);
    expect(await texts()).toHaveLength(0);
  });
});
