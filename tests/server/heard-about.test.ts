import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { findEngineerById } from '@/server/enquiries';
import { setFeature } from '@/server/features';
import { weeklyMetrics } from '@/server/metrics';
import { submitWebEnquiry } from '@/server/webform';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db); });
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const valid = { name: 'Priya Shah', phone: '07700 900140', postcode: 'se13 5ab', jobType: 'service_cert' as const };

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.heardAbout).toMatchObject({ demo: true, live: false });
});

describe('heard about, flag on', () => {
  beforeEach(async () => { await setFeature(db, eng.id, 'heardAbout', true); eng = (await findEngineerById(db, eng.id))!; });
  it('stores a valid answer', async () => {
    await submitWebEnquiry(db, p, eng, { ...valid, heardAbout: 'van' }, WED_10);
    expect((await rows())[0].heardAbout).toBe('van');
  });
  it('is optional', async () => {
    expect(await submitWebEnquiry(db, p, eng, valid, WED_10)).toEqual({ ok: true });
    expect((await rows())[0].heardAbout).toBeNull();
  });
  it('ignores an unknown answer', async () => {
    expect(await submitWebEnquiry(db, p, eng, { ...valid, heardAbout: 'nonsense' }, WED_10)).toEqual({ ok: true });
    expect((await rows())[0].heardAbout).toBeNull();
  });
  it('counts answers in the metrics', async () => {
    await submitWebEnquiry(db, p, eng, { ...valid, heardAbout: 'google' }, WED_10);
    await submitWebEnquiry(db, p, eng, { ...valid, phone: '07700 900141', heardAbout: 'google' }, WED_10);
    await submitWebEnquiry(db, p, eng, { ...valid, phone: '07700 900142', heardAbout: 'van' }, WED_10);
    const m = await weeklyMetrics(db, eng.id, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(m.byHeardAbout).toEqual({ google: 2, van: 1 });
  });
});

describe('heard about, flag off', () => {
  beforeEach(async () => { await setFeature(db, eng.id, 'heardAbout', false); eng = (await findEngineerById(db, eng.id))!; });
  it('does not store the answer', async () => {
    await submitWebEnquiry(db, p, eng, { ...valid, heardAbout: 'van' }, WED_10);
    expect((await rows())[0].heardAbout).toBeNull();
  });
});
