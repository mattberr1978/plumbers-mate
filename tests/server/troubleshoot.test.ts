import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { optOuts, simOutbox, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { createOrAttachEnquiry, findEngineerById, getEnquiry, type IntakeInput } from '@/server/enquiries';
import { setFeature } from '@/server/features';
import {
  answerStep, backStep, canTroubleshoot, finishTroubleshoot, getTroubleshoot, restartTroubleshoot, sendStepText,
} from '@/server/troubleshoot';
import { insertEngineer } from '../helpers';

// Before the real clock, so texts (stamped with the real time) fall after the guide started.
const T = fixedClock('2026-01-05T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db); });

const sms = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to).map((r) => (r.payload as { body: string }).body);
async function setFlag(key: 'remoteFix' | 'faultCodes', on: boolean) { await setFeature(db, eng.id, key, on); eng = (await findEngineerById(db, eng.id))!; }
async function enquiry(phone = '07700900981', extra: Partial<IntakeInput> = {}) {
  const { enquiry: e } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone: phone, text: 'Sam Smith here, no heating SE12 8AA', jobType: 'no_heat', ...extra }, T);
  return e;
}
const gate = async (id: string) => { for (const s of ['gas', 'co', 'danger', 'vulnerable'] as const) await answerStep(db, eng, id, s, 'no', T); };

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.remoteFix).toMatchObject({ demo: true, live: false });
});

describe('which enquiries get a Troubleshoot button', () => {
  it('flag on: breakdowns and no-heat enquiries only', async () => {
    await setFlag('remoteFix', true);
    expect(canTroubleshoot(eng, await enquiry('07700900981'))).toBe(true);
    expect(canTroubleshoot(eng, await enquiry('07700900982', { jobType: 'install', text: 'New boiler quote please SE12 8AA' }))).toBe(false);
  });
  it('flag off: none', async () => {
    await setFlag('remoteFix', false);
    expect(canTroubleshoot(eng, await enquiry())).toBe(false);
  });
});

describe('the guide', () => {
  beforeEach(async () => setFlag('remoteFix', true));

  it('a gas smell ends the guide and marks the enquiry as a gas job', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'yes', T);
    const after = (await getEnquiry(db, eng.id, e.id))!;
    expect(after.flags).toContain('gas_smell');
    expect(after.urgency).toBe(1);
    const view = (await getTroubleshoot(db, eng, e.id))!;
    expect(view.walk.node.id).toBe('stop_gas');
    await expect(answerStep(db, eng, e.id, 'co', 'no', T)).rejects.toThrow();
  });

  it('CO marks it urgent (red) and ends the guide', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'no', T);
    await answerStep(db, eng, e.id, 'co', 'unsure', T);
    expect((await getEnquiry(db, eng.id, e.id))!.urgency).toBe(1);
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('stop_co');
  });

  it('a vulnerable person flags the enquiry as priority', async () => {
    const e = await enquiry();
    for (const s of ['gas', 'co', 'danger'] as const) await answerStep(db, eng, e.id, s, 'no', T);
    await answerStep(db, eng, e.id, 'vulnerable', 'yes', T);
    expect((await getEnquiry(db, eng.id, e.id))!.flags).toContain('vulnerable');
  });

  it('can’t skip the gate: an answer for any other step is refused', async () => {
    const e = await enquiry();
    await expect(answerStep(db, eng, e.id, 'pressure', 'yes', T)).rejects.toThrow();
    await expect(sendStepText(db, p, eng, e.id, 'pressure', 'Hi')).rejects.toThrow();
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('gas');
  });

  it('Back undoes the last answer; Start again clears it', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'no', T);
    await answerStep(db, eng, e.id, 'co', 'no', T);
    await backStep(db, eng, e.id);
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('co');
    await restartTroubleshoot(db, eng, e.id);
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('gas');
  });

  it('a low-pressure fault code jumps to the pressure check after the gate', async () => {
    await setFlag('faultCodes', true);
    const e = await enquiry('07700900983', { text: 'Vaillant ecoTEC showing F22, no heating SE12 8AA' });
    await gate(e.id);
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('pressure');
  });

  it('with fault codes off it starts at the gas supply', async () => {
    await setFlag('faultCodes', false);
    const e = await enquiry('07700900983', { text: 'Vaillant ecoTEC showing F22, no heating SE12 8AA' });
    await gate(e.id);
    expect((await getTroubleshoot(db, eng, e.id))!.walk.node.id).toBe('supply');
  });
});

describe('texts', () => {
  beforeEach(async () => setFlag('remoteFix', true));

  it('sends the edited step text from the business number and keeps it on the timeline', async () => {
    const e = await enquiry();
    await gate(e.id);
    expect(await sendStepText(db, p, eng, e.id, 'supply', 'Hi Sam, it’s Gary. Does your hob work?')).toBe(true);
    expect(await sms('+447700900981')).toContain('Hi Sam, it’s Gary. Does your hob work?');
    const view = (await getTroubleshoot(db, eng, e.id))!;
    expect(view.timeline.some((t) => t.who === 'gary' && t.text.includes('Does your hob work?'))).toBe(true);
  });

  it('opted-out numbers get nothing – not the steps, not the "glad that’s sorted"', async () => {
    const e = await enquiry('07700900984');
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900984' }));
    await gate(e.id);
    expect(await sendStepText(db, p, eng, e.id, 'supply', 'Hi')).toBe(false);
    await answerStep(db, eng, e.id, 'supply', 'yes', T);
    await answerStep(db, eng, e.id, 'power', 'yes', T);
    await answerStep(db, eng, e.id, 'pressure', 'yes', T);
    await answerStep(db, eng, e.id, 'top_up', 'yes', T);
    await finishTroubleshoot(db, p, eng, e.id, 'fixed', null, T);
    expect(await sms('+447700900984')).toEqual([]);
  });

  it('an empty text is not sent', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'yes', T);
    await expect(sendStepText(db, p, eng, e.id, 'stop_gas', '   ')).rejects.toThrow();
  });
});

describe('outcomes', () => {
  beforeEach(async () => setFlag('remoteFix', true));

  it('Fixed by phone: the note is kept and the customer gets "Glad that’s sorted"', async () => {
    const e = await enquiry();
    await gate(e.id);
    for (const [s, a] of [['supply', 'yes'], ['power', 'yes'], ['pressure', 'yes'], ['top_up', 'yes']] as const) await answerStep(db, eng, e.id, s, a, T);
    await finishTroubleshoot(db, p, eng, e.id, 'fixed', 'Topped up to 1.2', T);
    const log = (await getEnquiry(db, eng.id, e.id))!.troubleshoot!;
    expect(log.outcome).toMatchObject({ kind: 'fixed', note: 'Topped up to 1.2' });
    expect((await sms('+447700900981')).at(-1)).toMatch(/Glad that’s sorted – any problems, just reply here/);
  });

  it('Visit needed: what was ruled out goes with it', async () => {
    const e = await enquiry();
    await gate(e.id);
    for (const [s, a] of [['supply', 'yes'], ['power', 'yes'], ['pressure', 'no'], ['code', 'yes'], ['frozen', 'no'], ['reset', 'no']] as const) await answerStep(db, eng, e.id, s, a, T);
    await finishTroubleshoot(db, p, eng, e.id, 'visit', null, T);
    const log = (await getEnquiry(db, eng.id, e.id))!.troubleshoot!;
    expect(log.outcome?.ruledOut).toEqual(expect.arrayContaining(['Gas supply OK', 'Pressure OK (1 bar or more)', 'Reset once – locked out again']));
    expect(await sms('+447700900981')).toEqual([]);
  });

  it('Unsafe – switched off records a warning note', async () => {
    const e = await enquiry();
    for (const s of ['gas', 'co'] as const) await answerStep(db, eng, e.id, s, 'no', T);
    await answerStep(db, eng, e.id, 'danger', 'yes', T);
    await finishTroubleshoot(db, p, eng, e.id, 'unsafe', 'Water dripping from the case', T);
    expect((await getEnquiry(db, eng.id, e.id))!.troubleshoot!.outcome).toMatchObject({ kind: 'unsafe', note: 'Water dripping from the case' });
  });

  it('a gas smell stop can’t be marked fixed by phone', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'yes', T);
    await expect(finishTroubleshoot(db, p, eng, e.id, 'fixed', null, T)).rejects.toThrow();
    await finishTroubleshoot(db, p, eng, e.id, 'unsafe', 'Told to ring 0800 111 999', T);
    expect((await getEnquiry(db, eng.id, e.id))!.troubleshoot!.outcome?.kind).toBe('unsafe');
  });

  it('no outcome before the safety gate is answered', async () => {
    const e = await enquiry();
    await answerStep(db, eng, e.id, 'gas', 'no', T);
    await expect(finishTroubleshoot(db, p, eng, e.id, 'fixed', null, T)).rejects.toThrow();
  });
});

describe('flag off', () => {
  it('nothing can be started, answered or sent, and the enquiry is untouched', async () => {
    await setFlag('remoteFix', false);
    const e = await enquiry();
    expect(await getTroubleshoot(db, eng, e.id)).toBeNull();
    await expect(answerStep(db, eng, e.id, 'gas', 'yes', T)).rejects.toThrow();
    await expect(sendStepText(db, p, eng, e.id, 'gas', 'Hi')).rejects.toThrow();
    const after = (await getEnquiry(db, eng.id, e.id))!;
    expect(after.flags).toEqual(e.flags);
    expect(after.troubleshoot).toBeNull();
    expect(await sms('+447700900981')).toEqual([]);
  });
});
