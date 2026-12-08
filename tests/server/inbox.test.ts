import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { engineers, enquiries, messages, simOutbox, type Engineer } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { listInbox, markSeen, closeEnquiry, declineEnquiry, snoozeEnquiry, callBack, canAccessFile } from '@/server/inbox';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db);
});

let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert>, owner = eng) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 5, phoneKind: 'mobile', customerPhone: `+4477009001${String(n).padStart(2, '0')}`, installToken: `tok${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}

describe('inbox', () => {
  it('orders new first, then urgency, then travel time (unknown last)', async () => {
    const old = new Date('2026-12-02T09:00:00Z');
    const seen = new Date('2026-12-02T12:00:00Z');
    const newer = new Date('2026-12-02T13:00:00Z');
    const service = await add({ jobType: 'service_cert', urgency: 3, travelMinutes: 5, createdAt: old });
    const heatNull = await add({ jobType: 'no_heat', urgency: 1, travelMinutes: null, createdAt: old });
    const heat15 = await add({ jobType: 'no_heat', urgency: 1, travelMinutes: 15, createdAt: old });
    const install = await add({ jobType: 'install', urgency: 2, travelMinutes: 30, createdAt: newer });
    await add({ jobType: 'other', status: 'done', createdAt: old });
    await db.update(engineers).set({ lastSeenAt: seen }).where(eq(engineers.id, eng.id));
    const rows = await listInbox(db, eng.id, fixedClock('2026-12-02T15:00:00Z'));
    expect(rows.map((r) => r.id)).toEqual([install.id, heat15.id, heatNull.id, service.id]);
    expect(rows[0]).toMatchObject({ isNew: true, jobLabel: 'New boiler', band: 'amber' });
    expect(rows[2]).toMatchObject({ isNew: false, band: 'unknown' });
  });

  it('hides snoozed enquiries until their time comes', async () => {
    const e = await add({ status: 'snoozed', snoozedUntil: new Date('2026-12-03T15:00:00Z') });
    expect(await listInbox(db, eng.id, fixedClock('2026-12-02T16:00:00Z'))).toHaveLength(0);
    expect((await listInbox(db, eng.id, fixedClock('2026-12-03T15:00:00Z'))).map((r) => r.id)).toEqual([e.id]);
  });

  it('markSeen makes everything old', async () => {
    await add({ createdAt: new Date('2026-12-02T09:00:00Z') });
    await markSeen(db, eng.id, fixedClock('2026-12-02T10:00:00Z'));
    expect((await listInbox(db, eng.id, fixedClock('2026-12-02T10:00:00Z')))[0].isNew).toBe(false);
  });

  it('closes with an outcome', async () => {
    const e = await add({});
    await closeEnquiry(db, eng.id, e.id, 'won');
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, e.id)));
    expect(row).toMatchObject({ status: 'done', outcome: 'won' });
  });

  it('declining a landline sends no SMS but still declines', async () => {
    const e = await add({ phoneKind: 'landline', customerPhone: '+442083181234' });
    await declineEnquiry(db, p, eng, e.id);
    expect(await db.select().from(simOutbox)).toHaveLength(0);
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, e.id)));
    expect(row.status).toBe('declined');
  });

  it('declining a mobile sends the polite text', async () => {
    const e = await add({});
    await declineEnquiry(db, p, eng, e.id);
    const [sms] = await db.select().from(simOutbox);
    expect((sms.payload as { body: string }).body).toBe("Sorry, Gary isn't able to help with this one. Thanks for getting in touch.");
  });

  it('snooze on Friday 16:00 comes back Monday 15:00 London', async () => {
    const e = await add({});
    await snoozeEnquiry(db, eng.id, e.id, fixedClock('2026-12-04T16:00:00Z'));
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, e.id)));
    expect(row.status).toBe('snoozed');
    expect(row.snoozedUntil?.toISOString()).toBe('2026-12-07T15:00:00.000Z');
  });

  it('call back rings Gary to bridge from the business number', async () => {
    const e = await add({ customerPhone: '+447700900123' });
    await callBack(db, p, eng, e.id);
    const [call] = await db.select().from(simOutbox);
    expect(call).toMatchObject({ kind: 'call', payload: { engineerMobile: eng.mobileNumber, customer: '+447700900123', callerId: eng.businessNumber, enquiryId: e.id } });
  });

  it('call back on a withheld enquiry throws', async () => {
    const e = await add({ phoneKind: 'withheld', customerPhone: null });
    await expect(callBack(db, p, eng, e.id)).rejects.toThrow(/no number/i);
  });

  it('actions cannot touch another engineer’s enquiry', async () => {
    const other = await insertEngineer(db);
    const theirs = await add({}, other);
    await expect(closeEnquiry(db, eng.id, theirs.id, 'won')).rejects.toThrow(/not found/i);
  });

  it('files are only served to the owning engineer', async () => {
    const other = await insertEngineer(db);
    await add({ recordingKey: 'recordings/REa.txt', photoKeys: [`${eng.id}/x/p1.jpg`] });
    expect(await canAccessFile(db, eng.id, 'recordings/REa.txt')).toBe(true);
    expect(await canAccessFile(db, eng.id, `${eng.id}/x/p1.jpg`)).toBe(true);
    expect(await canAccessFile(db, other.id, 'recordings/REa.txt')).toBe(false);
    expect(await canAccessFile(db, other.id, `${eng.id}/x/p1.jpg`)).toBe(false);
  });
});

describe('N2 grouped inbox: waiting on them', () => {
  const at = fixedClock('2026-12-02T16:00:00Z');
  it('without withWaiting nothing changes: Later stays hidden and nothing is marked waiting', async () => {
    await add({ status: 'snoozed', snoozedUntil: new Date('2026-12-03T15:00:00Z') });
    const open = await add({});
    const rows = await listInbox(db, eng.id, at);
    expect(rows.map((r) => r.id)).toEqual([open.id]);
    expect(rows[0].waiting).toBeUndefined();
  });

  it('withWaiting lists Later ones as waiting, and called-back ones still waiting for their photos', async () => {
    const later = await add({ status: 'snoozed', snoozedUntil: new Date('2026-12-03T15:00:00Z') });
    const photos = await add({ jobType: 'install', callbackAt: new Date('2026-12-02T15:00:00Z') });
    const gotPhotos = await add({ jobType: 'install', callbackAt: new Date('2026-12-02T15:00:00Z'), photoKeys: ['p/1.jpg'] });
    const notCalled = await add({ jobType: 'install' });
    for (const e of [photos, gotPhotos, notCalled]) {
      await withTenant(db, eng.id, (tx) => tx.insert(messages).values({ engineerId: eng.id, enquiryId: e.id, direction: 'out', kind: 'install_link', toNumber: e.customerPhone!, fromNumber: '+447700900000', body: 'photos please' }));
    }
    const rows = await listInbox(db, eng.id, at, { withWaiting: true });
    const waiting = Object.fromEntries(rows.map((r) => [r.id, r.waiting]));
    expect(waiting).toEqual({ [later.id]: true, [photos.id]: true, [gotPhotos.id]: false, [notCalled.id]: false });
  });
});
