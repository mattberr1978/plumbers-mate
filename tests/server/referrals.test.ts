import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { optOuts, simOutbox, referralLeads, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { pickReferrer, leadStatusLabel } from '@/domain/referrals';
import { captureLead, listMyReferrals, referrerFor, markRewardGiven, setLeadStatus } from '@/server/referrals';
import { insertEngineer } from '../helpers';

const NOW = fixedClock('2026-12-07T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
const lead = (o: Record<string, unknown> = {}) => ({ name: 'Bob Builder', phone: '07700 900961', trade: 'Builder', ref: eng.slug, source: 'job_link', ...o });
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
const leads = () => db.select().from(referralLeads);

beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { referrals: true } } });
});

describe('attribution', () => {
  it('is a feature, on in the demo and off for real engineers', () => {
    expect(FEATURES.referrals).toMatchObject({ demo: true, live: false });
  });
  it('first referrer wins: cookie before query, bad slugs ignored', () => {
    expect(pickReferrer('gary-gas', 'bob-boilers')).toBe('gary-gas');
    expect(pickReferrer(null, 'bob-boilers')).toBe('bob-boilers');
    expect(pickReferrer('../etc', null)).toBeNull();
  });
  it('only an engineer with the feature on counts as the referrer for the form', async () => {
    expect((await referrerFor(db, eng.slug))?.id).toBe(eng.id);
    const off = await insertEngineer(db, { settings: { features: { referrals: false } } });
    expect(await referrerFor(db, off.slug)).toBeNull();
    expect(await referrerFor(db, 'nobody-here')).toBeNull();
  });
  it('shows the right words for each stage', () => {
    expect(leadStatusLabel('joined', true)).toBe('Joined – reward given ✓');
  });
});

describe('captureLead', () => {
  it('tags the lead to the referring engineer and texts a thank-you', async () => {
    expect(await captureLead(db, p, lead(), NOW)).toEqual({ ok: true });
    const [l] = await leads();
    expect(l).toMatchObject({ referrerId: eng.id, source: 'job_link', phone: '+447700900961', selfReferral: false, alreadyUser: false });
    expect((await texts())[0]).toMatchObject({ to: '+447700900961', body: 'Thanks Bob – Matt from Plumbers Mate will be in touch. Reply STOP any time.' });
  });
  it('asks for a name and a mobile', async () => {
    const r = await captureLead(db, p, lead({ name: ' ', phone: '020 7946 0000' }), NOW);
    expect(r).toMatchObject({ ok: false, errors: { name: expect.any(String), phone: expect.any(String) } });
    expect(await leads()).toHaveLength(0);
  });
  it('self-referral is flagged', async () => {
    await captureLead(db, p, lead({ phone: eng.mobileNumber }), NOW);
    expect((await leads())[0]).toMatchObject({ selfReferral: true, alreadyUser: true });
    expect(await listMyReferrals(db, eng.id)).toEqual([]);
  });
  it('already a user is flagged', async () => {
    const other = await insertEngineer(db, { mobileNumber: '+447700900977' });
    await captureLead(db, p, lead({ phone: other.mobileNumber }), NOW);
    expect((await leads())[0]).toMatchObject({ alreadyUser: true, selfReferral: false });
    expect(await listMyReferrals(db, eng.id)).toEqual([]);
  });
  it('21st lead in an hour stores nothing', async () => {
    for (let i = 0; i < 20; i++) await captureLead(db, p, lead({ phone: `07700 9008${String(i).padStart(2, '0')}` }), NOW);
    expect(await leads()).toHaveLength(20);
    expect(await captureLead(db, p, lead({ phone: '07700 900999' }), NOW)).toEqual({ ok: true });
    expect(await leads()).toHaveLength(20);
  });
  it('a 4th lead from one mobile in a day stores nothing', async () => {
    for (let i = 0; i < 4; i++) await captureLead(db, p, lead(), NOW);
    expect(await leads()).toHaveLength(3);
  });
  it('bad ref is ignored, lead still saved', async () => {
    await captureLead(db, p, lead({ ref: '../etc' }), NOW);
    await captureLead(db, p, lead({ ref: 'gone-engineer', phone: '07700 900962' }), NOW);
    const rows = await leads();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.referrerId === null && r.source === 'direct')).toBe(true);
  });
  it('the honeypot stores nothing and sends nothing', async () => {
    expect(await captureLead(db, p, lead({ website: 'spam.example' }), NOW)).toEqual({ ok: true });
    expect(await leads()).toHaveLength(0);
    expect(await texts()).toHaveLength(0);
  });
  it('never texts an opted-out number, and only once a day', async () => {
    await db.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900961' });
    await captureLead(db, p, lead(), NOW);
    expect(await texts()).toHaveLength(0);
    await captureLead(db, p, lead({ phone: '07700 900962' }), NOW);
    await captureLead(db, p, lead({ phone: '07700 900962' }), NOW);
    expect(await texts()).toHaveLength(1);
    expect(await leads()).toHaveLength(3);
  });
  it('a referrer who has since left keeps their history but new links stop matching', async () => {
    await captureLead(db, p, lead(), NOW);
    expect((await leads())[0].referrerId).toBe(eng.id);
    await captureLead(db, p, lead({ ref: 'left-the-trade', phone: '07700 900962' }), NOW);
    expect((await leads())[1].referrerId).toBeNull();
  });
  it('engineer sees first names only', async () => {
    await captureLead(db, p, lead({ name: 'Bob Builder', postcode: 'SE12 8AA' }), NOW);
    const mine = await listMyReferrals(db, eng.id);
    expect(mine).toEqual([{ name: 'Bob', trade: 'Builder', status: 'new', rewardGiven: false, createdAt: expect.any(Date) }]);
    expect(JSON.stringify(mine)).not.toContain('900961');
  });
});

describe('rewards', () => {
  it('a reward can only be given once the lead has joined', async () => {
    await captureLead(db, p, lead(), NOW);
    const [l] = await leads();
    expect(await markRewardGiven(db, l.id, NOW)).toBe(false);
    await setLeadStatus(db, l.id, 'joined');
    expect(await markRewardGiven(db, l.id, NOW)).toBe(true);
    expect((await listMyReferrals(db, eng.id))[0]).toMatchObject({ status: 'joined', rewardGiven: true });
    await expect(setLeadStatus(db, l.id, 'bogus')).rejects.toThrow();
  });
});

describe('flag off', () => {
  it('the form is not offered for an engineer without the flag, so nothing changes', async () => {
    const off = await insertEngineer(db, { settings: { features: { referrals: false } } });
    expect(await referrerFor(db, off.slug)).toBeNull();
  });
});
