import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { engineers, enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { runDigest, runRetention } from '@/server/digest';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { mobileNumber: '+447700900200' });
});
let n = 0;
const add = (e: Partial<typeof enquiries.$inferInsert>) => { n++; return withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 5, phoneKind: 'mobile', installToken: `t${n}-${Math.random()}`, createdAt: new Date('2026-12-02T09:00:00Z'), ...e }).returning()).then((r) => r[0]); };
const digests = async () => (await db.select().from(simOutbox)).map((r) => (r.payload as { to: string; body: string })).filter((m) => m.to === '+447700900200');

describe('3pm digest', () => {
  it('texts a summary of new open enquiries at 15:00 on a workday', async () => {
    await add({ jobType: 'no_heat', urgency: 1 });
    await add({ jobType: 'install', urgency: 2 });
    await add({ jobType: 'service_cert', urgency: 3 });
    await add({ jobType: 'plumbing', status: 'done' });
    expect(await runDigest(db, p, fixedClock('2026-12-02T15:00:00Z'))).toBe(1);
    const [m] = await digests();
    expect(m.body).toBe('Gary Gas: 3 new enquiries (1 no heat, 1 install). http://localhost:3000/inbox');
  });

  it('only sends once a day', async () => {
    await add({});
    await runDigest(db, p, fixedClock('2026-12-02T15:00:00Z'));
    expect(await runDigest(db, p, fixedClock('2026-12-02T15:05:00Z'))).toBe(0);
    expect(await digests()).toHaveLength(1);
  });

  it('next day counts only enquiries since the last digest', async () => {
    await add({});
    await runDigest(db, p, fixedClock('2026-12-02T15:00:00Z'));
    await add({ createdAt: new Date('2026-12-03T08:00:00Z') });
    await runDigest(db, p, fixedClock('2026-12-03T15:00:00Z'));
    expect((await digests())[1].body).toMatch(/^Gary Gas: 1 new enquiry\. /);
  });

  it('does not send at weekends', async () => {
    await add({});
    expect(await runDigest(db, p, fixedClock('2026-12-05T15:00:00Z'))).toBe(0);
  });

  it('uses London time in summer (14:00Z is 15:00 BST)', async () => {
    await add({ createdAt: new Date('2026-07-01T09:00:00Z') });
    expect(await runDigest(db, p, fixedClock('2026-07-01T14:00:00Z'))).toBe(1);
  });

  it('sends nothing but records the run when there is nothing new', async () => {
    expect(await runDigest(db, p, fixedClock('2026-12-02T15:00:00Z'))).toBe(0);
    const [e] = await db.select().from(engineers).where(eq(engineers.id, eng.id));
    expect(e.settings.lastDigestAt).toBe('2026-12-02T15:00:00.000Z');
  });
});

describe('retention', () => {
  it('deletes recordings and photos older than the retention period', async () => {
    const now = fixedClock('2027-12-03T12:00:00Z');
    await p.files.put('recordings/old.txt', new Uint8Array([1]), 'text/plain');
    await p.files.put('recordings/new.txt', new Uint8Array([1]), 'text/plain');
    await p.files.put(`${eng.id}/x/old.jpg`, new Uint8Array([1]), 'image/jpeg');
    const old = await add({ recordingKey: 'recordings/old.txt', photoKeys: [`${eng.id}/x/old.jpg`], createdAt: new Date('2026-12-02T11:00:00Z') }); // 366 days
    const fresh = await add({ recordingKey: 'recordings/new.txt', createdAt: new Date('2026-12-04T12:00:00Z') }); // 364 days
    expect(await runRetention(db, p, now)).toBe(2);
    expect(await p.files.get('recordings/old.txt')).toBeNull();
    expect(await p.files.get(`${eng.id}/x/old.jpg`)).toBeNull();
    expect(await p.files.get('recordings/new.txt')).not.toBeNull();
    const rows = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(rows.find((r) => r.id === old.id)).toMatchObject({ recordingKey: null, photoKeys: [] });
    expect(rows.find((r) => r.id === fresh.id)?.recordingKey).toBe('recordings/new.txt');
  });
});
