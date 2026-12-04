import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { enquiries, simOutbox } from '@/db/schema';
import { createFakeProviders } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES, featureOn, type FeatureKey } from '@/domain/features';
import { addEngineer, addEngineerRequest } from '@/server/engineers';
import { requestLoginCode } from '@/server/auth';
import { insertEngineer } from '../helpers';

const input = {
  businessName: 'Dave Heating',
  ownerFirstName: 'Dave',
  mobile: '07700 900 321',
  businessNumber: '020 7946 0999',
  basePostcode: 'SE12 8AA',
  gasSafeNumber: '123456',
  hours: 'Mon-Fri 08:00-17:00, Sat 09:00-12:00',
};

let db: Db;
beforeEach(async () => { db = await createTestDb(); });

describe('adding a real engineer', () => {
  it('creates the engineer with their hours and no demo data', async () => {
    const r = await addEngineer(db, input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const eng = r.engineer;
    expect(eng).toMatchObject({ slug: 'dave-heating', businessName: 'Dave Heating', mobileNumber: '+447700900321', businessNumber: '+442079460999', basePostcode: 'SE12 8AA', gasSafeNumber: '123456' });
    expect(eng.branding).toEqual({ ownerFirstName: 'Dave', areas: [], reviews: [] });
    expect(eng.settings.answeringHours).toEqual([{ days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' }, { days: [6], from: '09:00', to: '12:00' }]);
    expect(eng.settings.workdays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(eng.settings.callbackFrom).toBe('08:00');
    expect(eng.settings.features ?? {}).toEqual({});
    expect(await db.select().from(enquiries)).toEqual([]);
  });

  it('can log in with the texted code because the mobile is stored the same way', async () => {
    await addEngineer(db, input);
    await requestLoginCode(db, createFakeProviders(db), '07700 900321', fixedClock('2026-12-02T16:00:00Z'));
    const [sent] = await db.select().from(simOutbox);
    expect(sent.payload).toMatchObject({ to: '+447700900321' });
  });

  it('leaves new features to Matt to switch on (Google reviews stay off)', async () => {
    const r = await addEngineer(db, input);
    if (!r.ok) throw new Error('not added');
    const live = { demo: false, overrides: r.engineer.settings.features ?? {}, envOn: [], envOff: [] };
    for (const key of Object.keys(FEATURES) as FeatureKey[]) expect(featureOn(key, live, FEATURES)).toBe(false);
  });

  it('gives a second engineer with the same name their own web address', async () => {
    await addEngineer(db, input);
    const r = await addEngineer(db, { ...input, mobile: '07700900322', businessNumber: '02079460998' });
    expect(r.ok && r.engineer.slug).toBe('dave-heating-2');
  });

  it('refuses a business number that is already in use', async () => {
    await insertEngineer(db, { businessNumber: '+442079460999' });
    const r = await addEngineer(db, input);
    expect(r).toEqual({ ok: false, errors: { businessNumber: expect.stringMatching(/already/i) } });
  });

  it('refuses a mobile that is already in use, so log-in codes go to one engineer', async () => {
    await insertEngineer(db, { mobileNumber: '+447700900321' });
    const r = await addEngineer(db, input);
    expect(r).toEqual({ ok: false, errors: { mobile: expect.stringMatching(/already/i) } });
  });

  it('refuses bad details without saving anything', async () => {
    const r = await addEngineer(db, { ...input, gasSafeNumber: 'x' });
    expect(r.ok).toBe(false);
  });
});

describe('POST /api/admin/engineers (addEngineerRequest)', () => {
  const call = (auth: string | null, body: unknown) =>
    addEngineerRequest(db, new Request('http://localhost/api/admin/engineers', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify(body) }));
  const basic = (pw: string) => `Basic ${btoa(`matt:${pw}`)}`;

  it('needs the admin password', async () => {
    expect((await call(null, input)).status).toBe(401);
    expect((await call(basic('wrong'), input)).status).toBe(401);
  });

  it('adds the engineer and says where they log in', async () => {
    const res = await call(basic('admin'), input);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ slug: 'dave-heating', businessName: 'Dave Heating', login: 'http://localhost:3000/login', website: 'http://localhost:3000/site/dave-heating' });
  });

  it('explains what is wrong', async () => {
    const res = await call(basic('admin'), { ...input, mobile: '' });
    expect(res.status).toBe(400);
    expect((await res.json()).errors.mobile).toBeTruthy();
  });
});
