import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { submitWebEnquiry } from '@/server/webform';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db);
});
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const valid = { name: 'Priya Shah', phone: '07700 900140', postcode: 'se13 5ab', jobType: 'service_cert' as const, message: 'Annual service please' };

describe('website enquiry form', () => {
  it('creates an enriched web_form enquiry and acknowledges it', async () => {
    expect(await submitWebEnquiry(db, p, eng, valid, WED_10)).toEqual({ ok: true });
    const [row] = await rows();
    expect(row).toMatchObject({ source: 'web_form', customerName: 'Priya Shah', customerPhone: '+447700900140', postcode: 'SE13 5AB', areaName: 'Lewisham', travelMinutes: 12, jobType: 'service_cert' });
    expect(row.transcript).toBe('Annual service please');
    const sms = await db.select().from(simOutbox);
    expect((sms[0].payload as { to: string; body: string })).toMatchObject({ to: '+447700900140' });
    expect((sms[0].payload as { body: string }).body).toContain('after 3pm today');
  });

  it('rejects a bad phone number', async () => {
    const res = await submitWebEnquiry(db, p, eng, { ...valid, phone: '12345' }, WED_10);
    expect(res.ok).toBe(false);
    expect(!res.ok && res.errors.phone).toBeTruthy();
    expect(await rows()).toHaveLength(0);
  });

  it('rejects a missing postcode', async () => {
    const res = await submitWebEnquiry(db, p, eng, { ...valid, postcode: '' }, WED_10);
    expect(!res.ok && res.errors.postcode).toBeTruthy();
  });

  it('requires a name', async () => {
    const res = await submitWebEnquiry(db, p, eng, { ...valid, name: ' ' }, WED_10);
    expect(!res.ok && res.errors.name).toBeTruthy();
  });

  it('silently drops bots that fill the honeypot', async () => {
    expect(await submitWebEnquiry(db, p, eng, { ...valid, website: 'http://spam' }, WED_10)).toEqual({ ok: true });
    expect(await rows()).toHaveLength(0);
  });

  it('install enquiries save the inline boiler details and photos without sending the photo link', async () => {
    const install = { propertyType: 'flat', bedrooms: 2, bathrooms: 1, boilerType: 'not_sure', boilerLocation: '', timescale: 'asap' };
    const photo = { name: 'b.jpg', type: 'image/jpeg', data: new Uint8Array([1, 2, 3]) };
    expect(await submitWebEnquiry(db, p, eng, { ...valid, jobType: 'install', install, photos: [photo] }, WED_10)).toEqual({ ok: true });
    const [row] = await rows();
    expect(row.installAnswers).toMatchObject({ propertyType: 'flat', bedrooms: 2 });
    expect(row.photoKeys).toHaveLength(1);
    const bodies = (await db.select().from(simOutbox)).map((r) => (r.payload as { body: string }).body);
    expect(bodies.some((b) => b.includes('/i/'))).toBe(false);
  });

  it('install enquiries with bad boiler details are rejected', async () => {
    const res = await submitWebEnquiry(db, p, eng, { ...valid, jobType: 'install', install: { propertyType: 'castle' } }, WED_10);
    expect(!res.ok && res.errors.install).toBeTruthy();
    expect(await rows()).toHaveLength(0);
  });

  it('a boiler quote with no message still gets a summary, a big-job flag and a cylinder note', async () => {
    const install = { propertyType: 'house', bedrooms: 3, bathrooms: 1, boilerType: 'regular', boilerLocation: 'Airing cupboard', timescale: 'within_month' };
    expect(await submitWebEnquiry(db, p, eng, { ...valid, message: '', jobType: 'install', install }, WED_10)).toEqual({ ok: true });
    const [row] = await rows();
    expect(row.summary).toBe('New boiler quote: 3-bed house, 1 bathroom, regular boiler now (airing cupboard), within a month');
    expect(row.flags).toContain('big_job');
    const bodies = (await db.select().from(simOutbox)).map((r) => (r.payload as { body: string }).body);
    expect(bodies.some((b) => b.startsWith('BIG JOB: new boiler quote'))).toBe(true);
  });

  it('a boiler quote with a message keeps what they said and adds the key facts once', async () => {
    const install = { propertyType: 'flat', bedrooms: 2, bathrooms: 1, boilerType: 'combi', boilerLocation: '', timescale: 'asap' };
    await submitWebEnquiry(db, p, eng, { ...valid, jobType: 'install', install, message: 'Old Baxi keeps losing pressure, want a new one' }, WED_10);
    const [row] = await rows();
    expect(row.summary).toMatch(/– 2-bed flat, 1 bathroom, combi now, wants it ASAP$/);
    expect(row.summary!.split('2-bed flat').length).toBe(2);
  });
});

