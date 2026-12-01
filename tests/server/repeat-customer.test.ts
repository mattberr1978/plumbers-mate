import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { seenBeforeNote } from '@/domain/repeat';
import { fixedClock } from '@/domain/time';
import { listInbox } from '@/server/inbox';
import { seenBefore } from '@/server/repeat';
import { insertEngineer } from '../helpers';

const PHONE = '+447700900555';
let db: Db; let eng: Engineer; let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert>, owner: Engineer = eng) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 5, phoneKind: 'mobile', customerPhone: PHONE, installToken: `rc${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}
const clock = fixedClock('2026-12-02T15:00:00Z');
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db, { settings: { features: { repeatCustomer: true } } }); });

it('is registered as a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.repeatCustomer).toMatchObject({ demo: true, live: false });
});

describe('seenBeforeNote wording', () => {
  it('says how many jobs and what the last one was', () => {
    expect(seenBeforeNote({ count: 2, lastId: 'x', lastJobType: 'service_cert', lastAt: new Date('2026-03-10T10:00:00Z') })).toBe('Seen before · 2 jobs · last: service, Mar 2026');
    expect(seenBeforeNote({ count: 1, lastId: 'x', lastJobType: null, lastAt: new Date('2026-03-10T10:00:00Z') })).toBe('Seen before · 1 job · last: Mar 2026');
  });
});

describe('seenBefore', () => {
  it('finds earlier enquiries from the same number, newest as "last"', async () => {
    await add({ jobType: 'install', createdAt: new Date('2026-01-10T10:00:00Z'), status: 'done' });
    const last = await add({ jobType: 'service_cert', createdAt: new Date('2026-03-10T10:00:00Z'), status: 'done' });
    const now = await add({ createdAt: new Date('2026-12-01T10:00:00Z') });
    const m = await seenBefore(db, eng.id, [now]);
    expect(m.get(now.id)).toMatchObject({ count: 2, lastId: last.id, lastJobType: 'service_cert' });
  });

  it('does not count later enquiries or itself', async () => {
    const first = await add({ createdAt: new Date('2026-01-10T10:00:00Z') });
    await add({ createdAt: new Date('2026-02-10T10:00:00Z') });
    expect((await seenBefore(db, eng.id, [first])).has(first.id)).toBe(false);
  });

  it('never matches another engineer’s customer with the same number', async () => {
    const other = await insertEngineer(db);
    await add({ createdAt: new Date('2026-01-10T10:00:00Z') }, other);
    const now = await add({ createdAt: new Date('2026-12-01T10:00:00Z') });
    expect((await seenBefore(db, eng.id, [now])).has(now.id)).toBe(false);
  });

  it('never matches withheld numbers', async () => {
    await add({ customerPhone: null, phoneKind: 'withheld', createdAt: new Date('2026-01-10T10:00:00Z') });
    const now = await add({ customerPhone: null, phoneKind: 'withheld', createdAt: new Date('2026-12-01T10:00:00Z') });
    const odd = await add({ customerPhone: 'withheld', phoneKind: 'withheld', createdAt: new Date('2026-12-01T11:00:00Z') });
    const m = await seenBefore(db, eng.id, [now, odd]);
    expect(m.size).toBe(0);
  });
});

describe('inbox row', () => {
  it('carries the note when the flag is on, and nothing when off', async () => {
    const old = await add({ jobType: 'service_cert', status: 'done', createdAt: new Date('2026-03-10T10:00:00Z') });
    await add({ createdAt: new Date('2026-12-01T10:00:00Z') });
    const on = await listInbox(db, eng.id, clock);
    expect(on[0].seenBefore).toMatchObject({ count: 1, lastId: old.id });
    const off = await insertEngineer(db, { settings: { features: { repeatCustomer: false } } });
    await add({ createdAt: new Date('2026-03-10T10:00:00Z') }, off);
    await add({ createdAt: new Date('2026-12-01T10:00:00Z') }, off);
    expect((await listInbox(db, off.id, clock))[0].seenBefore).toBeNull();
  });
});
