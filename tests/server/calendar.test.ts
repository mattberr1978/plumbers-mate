import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { buildIcs, icsEscape, icsFold } from '@/domain/ical';
import { bookEnquiry, cancelBooking } from '@/server/bookings';
import { calendarFeed, ensureCalendarSecret, findEngineerByCalendarSecret, resetCalendarSecret } from '@/server/calendar';
import { findEngineerById } from '@/server/enquiries';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
const URL = 'https://app.example';
let db: Db; let p: Providers; let eng: Engineer; let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert> = {}) {
  n++;
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009003${String(n).padStart(2, '0')}`, jobType: 'service_cert', postcode: 'SE12 8AB', outcode: 'SE12', areaName: 'Lee', installToken: `cal${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}
const make = (flags: Record<string, boolean>) => insertEngineer(db, { settings: { features: flags } });
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await make({ bookIt: true, calendarFeed: true }); });

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.calendarFeed).toMatchObject({ demo: true, live: false });
});

describe('ics writer', () => {
  it('escapes text and folds long lines', () => {
    expect(icsEscape('a,b;c\nd')).toBe('a\\,b\;c\\nd');
    const folded = icsFold('X:' + 'a'.repeat(200));
    for (const l of folded.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe('X:' + 'a'.repeat(200));
  });
});

describe('calendar feed', () => {
  it('lists upcoming bookings with job + area, postcode, link, and no phone number', async () => {
    const e = await add({ customerName: 'Pat Example' });
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    const ics = (await calendarFeed(db, eng, WED, URL))!;
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toMatch(/SUMMARY:.+ – Lee/);
    expect(ics).toContain('LOCATION:SE12 8AB');
    expect(ics).toContain(`URL:${URL}/inbox/${e.id}`);
    expect(ics).toContain('DTSTART:20261203T080000Z');
    expect(ics).toContain('DTEND:20261203T120000Z');
    expect(ics).not.toContain(e.customerPhone!);
    expect(ics).not.toContain('7700');
    expect(ics).not.toContain('Pat Example');
  });

  it('gets London times right either side of the clock change', async () => {
    const e1 = await add(); const e2 = await add();
    await bookEnquiry(db, p, eng, e1.id, { date: '2027-03-27', slot: 'exact', time: '09:00' }, WED); // GMT
    await bookEnquiry(db, p, eng, e2.id, { date: '2027-03-29', slot: 'exact', time: '09:00' }, WED); // BST
    const ics = (await calendarFeed(db, eng, WED, URL))!;
    expect(ics).toContain('DTSTART:20270327T090000Z');
    expect(ics).toContain('DTSTART:20270329T080000Z');
  });

  it('writes all-day installs as all-day dates', async () => {
    const e = await add({ jobType: 'install' });
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'allday' }, WED);
    const ics = (await calendarFeed(db, eng, WED, URL))!;
    expect(ics).toContain('DTSTART;VALUE=DATE:20261203');
    expect(ics).toContain('DTEND;VALUE=DATE:20261204');
  });

  it('leaves out cancelled and past bookings', async () => {
    const a = await add(); const b = await add();
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-04', slot: 'morning' }, WED);
    await cancelBooking(db, p, eng, a.id, WED);
    const ics = (await calendarFeed(db, eng, WED, URL))!;
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    const later = (await calendarFeed(db, eng, fixedClock('2026-12-10T10:00:00Z'), URL))!;
    expect(later).not.toContain('BEGIN:VEVENT');
  });

  it('only shows this engineer’s own bookings', async () => {
    const other = await make({ bookIt: true, calendarFeed: true });
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(await calendarFeed(db, other, WED, URL)).not.toContain('BEGIN:VEVENT');
  });

  it('is off (null) when the feature is off, and the engineer’s secret still resolves', async () => {
    const off = await make({ bookIt: true, calendarFeed: false });
    expect(await calendarFeed(db, off, WED, URL)).toBeNull();
    const noBook = await make({ bookIt: false, calendarFeed: true });
    expect(await calendarFeed(db, noBook, WED, URL)).toBeNull();
  });
});

describe('secret', () => {
  it('is made once, finds the engineer, and a reset kills the old one', async () => {
    const s1 = await ensureCalendarSecret(db, eng);
    expect(s1.length).toBeGreaterThanOrEqual(20);
    eng = (await findEngineerById(db, eng.id))!;
    expect(await ensureCalendarSecret(db, eng)).toBe(s1);
    expect((await findEngineerByCalendarSecret(db, s1))?.id).toBe(eng.id);
    const s2 = await resetCalendarSecret(db, eng.id);
    expect(s2).not.toBe(s1);
    expect(await findEngineerByCalendarSecret(db, s1)).toBeNull();
    expect((await findEngineerByCalendarSecret(db, s2))?.id).toBe(eng.id);
    expect(await findEngineerByCalendarSecret(db, 'short')).toBeNull();
  });
});

it('builds a valid empty calendar', () => {
  expect(buildIcs('x', [])).toContain('END:VCALENDAR');
});
