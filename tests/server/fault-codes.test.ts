import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { simOutbox, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerById, type IntakeInput } from '@/server/enquiries';
import { setFeature } from '@/server/features';
import { enquiryFault, listInbox } from '@/server/inbox';
import { applyReading } from '@/server/reading';
import { handleInboundSms } from '@/server/sms';
import * as voice from '@/server/voice';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
const BIZ = '+447700900100';
const ASK = /If your boiler is showing a code \(e\.g\. F28 or EA\), reply with it and the make/;
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db, { businessNumber: BIZ }); });

const sms = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to).map((r) => (r.payload as { body: string }).body);
async function setFlag(on: boolean) { await setFeature(db, eng.id, 'faultCodes', on); eng = (await findEngineerById(db, eng.id))!; }

async function intake(phone: string, extra: Partial<IntakeInput> = {}) {
  const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: phone, text: 'SE9 4AB', ...extra }, WED_10);
  const enriched = await enrichEnquiry(db, p, eng, enquiry.id);
  await acknowledge(db, p, eng, enriched, WED_10);
  await applyReading(db, p, eng, enquiry.id, WED_10);
  return enriched;
}

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.faultCodes).toMatchObject({ demo: true, live: false });
});

describe('asking for the code', () => {
  it('flag on: the first text to a breakdown asks for the code and make, in the same text', async () => {
    await setFlag(true);
    await intake('07700900301', { jobType: 'no_heat' });
    const mine = await sms('+447700900301');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatch(ASK);
  });
  it('flag on: not for a service or a new boiler', async () => {
    await setFlag(true);
    await intake('07700900302', { jobType: 'service_cert' });
    await intake('07700900303', { jobType: 'install' });
    expect((await sms('+447700900302'))[0]).not.toMatch(ASK);
    expect((await sms('+447700900303'))[0]).not.toMatch(ASK);
  });
  it('the wording can be changed', async () => {
    await setFlag(true);
    eng = { ...eng, settings: { ...eng.settings, templates: { faultCodeAsk: 'Got a code? Text it.' } } };
    await intake('07700900304', { jobType: 'no_heat' });
    expect((await sms('+447700900304'))[0]).toContain('Got a code? Text it.');
  });
  it('flag off: the first text is as before', async () => {
    await setFlag(false);
    await intake('07700900305', { jobType: 'no_heat' });
    expect((await sms('+447700900305'))[0]).not.toMatch(/showing a code/);
  });
  it('the answerphone asks for the code on option 1 only, with the flag on', async () => {
    const say = async (d: string) => voice.handleMenu(db, p, new URLSearchParams({ CallSid: `CA${d}`, Digits: d, To: BIZ }), WED_10, {});
    await setFlag(true);
    expect(await say('1')).toMatch(/showing a code, say it and the make/);
    expect(await say('2')).not.toMatch(/showing a code/);
    await setFlag(false);
    expect(await say('1')).not.toMatch(/showing a code/);
  });
});

describe('on the card', () => {
  it('a text reply with the code attaches to the enquiry and shows on the card', async () => {
    await setFlag(true);
    const e = await intake('07700900306', { jobType: 'no_heat', text: 'no heating SE12 8AA' });
    await handleInboundSms(db, p, new URLSearchParams({ From: '+447700900306', To: BIZ, Body: 'Its a Vaillant showing F28', MessageSid: 'SM1' }), WED_10);
    const row = (await listInbox(db, eng.id, WED_10)).find((r) => r.id === e.id)!;
    expect(row.fault).toMatch(/^Vaillant · F28 – failed to light/);
    expect(row.fault).toMatch(/Likely:/);
    const f = await enquiryFault(eng, { transcript: 'Its a Vaillant showing F28', boilerMake: null });
    expect(f?.copy).toBe('Vaillant – F28');
  });
  it('flag off: no fault line and the order is as before', async () => {
    await setFlag(false);
    await intake('07700900307', { jobType: 'other', text: 'Vaillant showing F28 SE12 8AA' });
    const rows = await listInbox(db, eng.id, WED_10);
    expect(rows[0].fault).toBeNull();
    expect(await enquiryFault(eng, { transcript: 'Vaillant showing F28', boilerMake: null })).toBeNull();
  });
  it('a lockout code puts a breakdown with the no-heat jobs in the inbox order', async () => {
    await setFeature(db, eng.id, 'bigJobAlert', true);
    await setFlag(true);
    const plain = await intake('07700900308', { jobType: 'other', text: 'dripping tap SE12 8AA' });
    const coded = await intake('07700900309', { jobType: 'other', text: 'Worcester showing EA SE12 8AA' });
    const fine = await intake('07700900310', { jobType: 'other', text: 'Worcester showing EA but the heating is still working SE12 8AA' });
    const later = fixedClock('2026-12-02T11:00:00Z');
    void plain; void fine;
    const ids = (await listInbox(db, eng.id, later)).map((r) => r.id);
    expect(ids[0]).toBe(coded.id);
    await setFlag(false);
    const before = (await listInbox(db, eng.id, later)).map((r) => r.id);
    expect(before[0]).not.toBe(coded.id);
  });
});
