import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { isBoilerJob, photoKindFromKey, photoLabel } from '@/domain/boiler-photos';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerById, type IntakeInput } from '@/server/enquiries';
import { setFeature } from '@/server/features';
import { getInstallPage, saveBoilerPhotos, saveInstallDetails, InstallError, NotFoundError } from '@/server/install';
import { submitWebEnquiry } from '@/server/webform';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db); });

const jpg = (kind?: 'boiler' | 'badge' | 'pipework') => ({ name: 'a.jpg', type: 'image/jpeg', data: new Uint8Array([0xff, 0xd8, 0xff, 1]), kind });
const sms = async () => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms').map((r) => r.payload as { to: string; body: string });
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const PHOTO_ASK = /photo of your boiler, the data badge/;

async function intake(phone: string, extra: Partial<IntakeInput> = {}) {
  const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: phone, text: 'SE9 4AB', ...extra }, WED_10);
  const enriched = await enrichEnquiry(db, p, eng, enquiry.id);
  await acknowledge(db, p, eng, enriched, WED_10);
  return enriched;
}
async function setFlag(on: boolean) { await setFeature(db, eng.id, 'boilerPhotos', on); eng = (await findEngineerById(db, eng.id))!; }
const turnOn = () => setFlag(true);

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.boilerPhotos).toMatchObject({ demo: true, live: false });
});

describe('boiler photo helpers', () => {
  it('knows which jobs are boiler jobs', () => {
    expect(isBoilerJob({ jobType: 'no_heat' })).toBe(true);
    expect(isBoilerJob({ jobType: 'service_cert' })).toBe(true);
    expect(isBoilerJob({ jobType: 'install' })).toBe(true);
    expect(isBoilerJob({ jobType: 'other', transcript: 'my boiler is making a noise' })).toBe(true);
    expect(isBoilerJob({ jobType: 'other', transcript: 'a dripping tap' })).toBe(false);
    expect(isBoilerJob({ jobType: 'plumbing', transcript: 'boiler' })).toBe(false);
  });
  it('reads the label from the stored key', () => {
    expect(photoKindFromKey('e/q/badge-123.jpg')).toBe('badge');
    expect(photoLabel('e/q/pipework-1.png')).toBe('Pipework');
    expect(photoLabel('e/q/1234-abc.jpg')).toBe('Photo');
  });
});

describe('first text, flag on', () => {
  beforeEach(turnOn);
  it.each(['no_heat', 'service_cert', 'install'] as const)('asks for photos on a %s job, in one text', async (jobType) => {
    const e = await intake('07700900301', { jobType });
    const mine = (await sms()).filter((m) => m.to === '+447700900301');
    expect(mine).toHaveLength(1);
    expect(mine[0].body).toMatch(PHOTO_ASK);
    expect(mine[0].body).toContain(`/i/${e.installToken}`);
  });
  it('asks when "other" mentions a boiler, not otherwise', async () => {
    await intake('07700900302', { jobType: 'other', text: 'SE9 4AB my boiler keeps cutting out' });
    await intake('07700900303', { jobType: 'plumbing', text: 'SE9 4AB leaking tap' });
    const all = await sms();
    expect(all.find((m) => m.to === '+447700900302')!.body).toMatch(PHOTO_ASK);
    expect(all.find((m) => m.to === '+447700900303')!.body).not.toMatch(PHOTO_ASK);
  });
});

describe('first text, flag off', () => {
  it('is exactly as before: only installs get the old photo link', async () => {
    await setFlag(false);
    await intake('07700900305', { jobType: 'no_heat' });
    const e = await intake('07700900306', { jobType: 'install' });
    const all = await sms();
    expect(all.find((m) => m.to === '+447700900305')!.body).not.toMatch(/photo|\/i\//);
    const inst = all.find((m) => m.to === '+447700900306')!.body;
    expect(inst).toContain('add a few photos of your boiler here');
    expect(inst).toContain(`/i/${e.installToken}`);
  });
});

describe('saving labelled photos', () => {
  beforeEach(turnOn);
  it('stores each photo with its label in the key (non-install job, no questions)', async () => {
    const e = await intake('07700900307', { jobType: 'no_heat' });
    await saveBoilerPhotos(db, p, e.installToken, [jpg('boiler'), jpg('badge'), jpg('pipework')]);
    const [row] = await rows();
    expect(row.photoKeys.map(photoLabel)).toEqual(['Boiler', 'Data badge', 'Pipework']);
    expect((await p.files.get(row.photoKeys[0]))?.contentType).toBe('image/jpeg');
  });
  it('install details keep the labels too', async () => {
    const e = await intake('07700900308', { jobType: 'install' });
    const answers = { propertyType: 'house', bedrooms: 3, bathrooms: 1, boilerType: 'combi', boilerLocation: 'Kitchen', timescale: 'asap' };
    await saveInstallDetails(db, p, e.installToken, answers, [jpg('badge')]);
    expect((await rows())[0].photoKeys.map(photoLabel)).toEqual(['Data badge']);
  });
  it('keeps the 6 photo limit and rejects non-images', async () => {
    const e = await intake('07700900309', { jobType: 'no_heat' });
    await saveBoilerPhotos(db, p, e.installToken, [jpg('boiler'), jpg('badge'), jpg('pipework')]);
    await saveBoilerPhotos(db, p, e.installToken, [jpg('boiler'), jpg('badge'), jpg('pipework')]);
    await expect(saveBoilerPhotos(db, p, e.installToken, [jpg('boiler')])).rejects.toThrow(/up to 6 photos/i);
    const e2 = await intake('07700900310', { jobType: 'no_heat' });
    await expect(saveBoilerPhotos(db, p, e2.installToken, [{ name: 'x.pdf', type: 'application/pdf', data: new Uint8Array([1]), kind: 'boiler' }])).rejects.toBeInstanceOf(InstallError);
  });
  it('unknown link is not found', async () => {
    await expect(saveBoilerPhotos(db, p, 'nope-nope', [jpg('boiler')])).rejects.toBeInstanceOf(NotFoundError);
  });
  it('the photo page says which job it is for', async () => {
    const e = await intake('07700900311', { jobType: 'no_heat' });
    expect(await getInstallPage(db, e.installToken)).toMatchObject({ isInstall: false, photoCount: 0 });
  });
});

describe('website form', () => {
  const valid = { name: 'Priya Shah', phone: '07700 900312', postcode: 'se13 5ab', jobType: 'no_heat' as const };
  it('flag on: photos on a no-heat enquiry are saved with labels and the text does not ask again', async () => {
    await turnOn();
    await submitWebEnquiry(db, p, eng, { ...valid, photos: [jpg('boiler'), jpg('badge')] }, WED_10);
    expect((await rows())[0].photoKeys.map(photoLabel)).toEqual(['Boiler', 'Data badge']);
    expect((await sms()).filter((m) => m.to === '+447700900312').every((m) => !PHOTO_ASK.test(m.body))).toBe(true);
  });
  it('flag on: no photos sent, so the text asks for them', async () => {
    await turnOn();
    await submitWebEnquiry(db, p, eng, valid, WED_10);
    expect((await sms()).some((m) => PHOTO_ASK.test(m.body))).toBe(true);
  });
  it('flag off: photos on a no-heat enquiry are ignored, as before', async () => {
    await setFlag(false);
    await submitWebEnquiry(db, p, eng, { ...valid, photos: [jpg('boiler')] }, WED_10);
    expect((await rows())[0].photoKeys).toEqual([]);
  });
});
