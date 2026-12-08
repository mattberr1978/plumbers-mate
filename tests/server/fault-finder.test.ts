import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { simOutbox, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import type { Cause } from '@/domain/kt';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { COMMON_CAUSES, fakeAdvisor, type AdvisorInput } from '@/providers/advisor';
import { createCustomer } from '@/server/customers';
import { createOrAttachEnquiry, findEngineerById, type IntakeInput } from '@/server/enquiries';
import { setFeature } from '@/server/features';
import {
  answerFact, answerSafety, backFaultFind, confirmFix, enoughFacts, faultFindForEnquiry, getFaultFind, invoiceLines, noticePrefill,
  recordPrefill, recordTest, scrub, sendFoundText, setChanges, startFaultFind, stateProblem,
} from '@/server/fault-finder';
import { getRecord, startRecord } from '@/server/certificates';
import { getNotice, startNotice } from '@/server/notices';
import { insertEngineer } from '../helpers';

const T = fixedClock('2026-12-07T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let seen: AdvisorInput[];

/** The fake advisor, recording what it was told. */
function spyAdvisor(causes: Cause[] = COMMON_CAUSES) {
  const inner = fakeAdvisor(causes);
  return { name: 'spy', causes: async (i: AdvisorInput) => { seen.push(structuredClone(i)); return inner.causes(i); } };
}

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db); seen = [];
  p = { ...p, advisor: spyAdvisor() };
  await flag(true);
});
async function flag(on: boolean) { await setFeature(db, eng.id, 'faultFinder', on); eng = (await findEngineerById(db, eng.id))!; }
async function enquiry(extra: Partial<IntakeInput> = {}) {
  const { enquiry: e } = await createOrAttachEnquiry(db, eng, {
    source: 'sms', rawPhone: '07700900951', text: 'Sam Smith at 14 Manor Road SE12 8AA, my Worcester Greenstar 30i shows EA, no heating', jobType: 'no_heat', ...extra,
  }, T);
  return e;
}
const passGate = async (id: string) => { for (const q of ['gas', 'co', 'spillage'] as const) await answerSafety(db, eng, id, q, 'no'); };
const sms = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to).map((r) => (r.payload as { body: string }).body);

it('is switched off everywhere (dropped 7 Dec 2026 – too slow on the job)', () => {
  expect(FEATURES.faultFinder).toMatchObject({ demo: false, live: false });
});

describe('flag off: exactly as before', () => {
  it('nothing can be started or shown', async () => {
    const e = await enquiry();
    await flag(false);
    await expect(startFaultFind(db, eng, { enquiryId: e.id }, T)).rejects.toThrow(/switched off/);
    expect(await faultFindForEnquiry(db, eng, e.id)).toBeNull();
    expect(await invoiceLines(db, eng, '00000000-0000-0000-0000-000000000000')).toEqual([]);
  });
  it('a find started while on can’t be viewed once switched off', async () => {
    const f = await startFaultFind(db, eng, {}, T);
    await flag(false);
    expect(await getFaultFind(db, eng, f.id)).toBeNull();
  });
});

describe('safety first – can’t be skipped', () => {
  it('the problem can’t be stated until gas, CO and spillage are all no', async () => {
    const f = await startFaultFind(db, eng, {}, T);
    await expect(stateProblem(db, p, eng, f.id, 'No CH', null)).rejects.toThrow(/safety/);
    await expect(answerSafety(db, eng, f.id, 'co', 'no')).rejects.toThrow(/current question/);
    await answerSafety(db, eng, f.id, 'gas', 'no');
    await answerSafety(db, eng, f.id, 'co', 'no');
    await expect(stateProblem(db, p, eng, f.id, 'No CH', null)).rejects.toThrow(/safety/);
    await answerSafety(db, eng, f.id, 'spillage', 'no');
    await stateProblem(db, p, eng, f.id, 'No CH', null);
    expect((await getFaultFind(db, eng, f.id))!.stage).toBe('facts');
  });
  it('a yes stops it and goes to a warning notice pre-filled with what was found', async () => {
    const e = await enquiry();
    const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
    await answerSafety(db, eng, f.id, 'gas', 'no');
    await answerSafety(db, eng, f.id, 'co', 'yes');
    const v = (await getFaultFind(db, eng, f.id))!;
    expect(v.stage).toBe('unsafe');
    expect(v.find.status).toBe('unsafe');
    await expect(answerSafety(db, eng, f.id, 'spillage', 'no')).rejects.toThrow(/unsafe/);
    await expect(stateProblem(db, p, eng, f.id, 'x', null)).rejects.toThrow(/unsafe/);
    await backFaultFind(db, eng, f.id);
    expect((await getFaultFind(db, eng, f.id))!.stage).toBe('unsafe');

    const pre = await noticePrefill(db, eng, f.id);
    const doc = await startNotice(db, eng, { prefill: pre.prefill, phone: pre.phone }, T);
    const n = (await getNotice(db, eng.id, doc.id))!.notice;
    expect(n.whatsWrong).toBe('Signs of carbon monoxide.');
    expect(n.appliance).toMatch(/Worcester/);
    expect(n.classification).toBeNull(); // Gary decides ID / AR
    expect(seen).toHaveLength(0); // nothing went to the advisor
  });
  it('not sure counts as yes', async () => {
    const f = await startFaultFind(db, eng, {}, T);
    await answerSafety(db, eng, f.id, 'gas', 'unsure');
    expect((await getFaultFind(db, eng, f.id))!.stage).toBe('unsafe');
  });
});

describe('personal details never go to the advisor', () => {
  it('the advisor gets the job facts only', async () => {
    const e = await enquiry();
    await createCustomer(db, eng, { firstName: 'Sam', surname: 'Smith', phone: '07700900951', email: 'sam@example.com', billingAddress: '14 Manor Road', billingPostcode: 'SE12 8AA', enquiryId: e.id }, { property: { address: '14 Manor Road', postcode: 'SE12 8AA' } });
    const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, 'Sam Smith, 14 Manor Road SE12 8AA (07700 900951): no CH, EA', 'Worcester Bosch Greenstar 30i');
    await answerFact(db, eng, f.id, 'service', 'both');
    await enoughFacts(db, eng, f.id);
    await setChanges(db, p, eng, f.id, ['frost']);
    expect(seen.length).toBeGreaterThan(0);
    const sent = JSON.stringify(seen);
    for (const secret of ['Sam', 'Smith', 'Manor', '07700', '900951', 'SE12', '8AA', 'example.com']) expect(sent).not.toContain(secret);
    expect(seen.at(-1)).toMatchObject({ makeModel: 'Worcester Bosch Greenstar 30i', faultCode: 'EA', changes: ['frost'], facts: { service: 'both', lockout: 'yes' } });
  });
  it('scrub takes out names, numbers and postcodes', () => {
    expect(scrub('Mrs Patel on +44 7700 900123 at BR1 3AA says hi', ['Mrs Patel'])).toBe('… on … at … says hi');
  });
});

describe('KT flow with the rules advisor', () => {
  it('pre-fills what we know, asks the next question, re-ranks on test results and keeps the fix', async () => {
    const e = await enquiry();
    const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
    expect((await startFaultFind(db, eng, { enquiryId: e.id }, T)).id).toBe(f.id); // carries on, not a second one
    const v0 = (await getFaultFind(db, eng, f.id))!;
    expect(v0.find.makeModel).toMatch(/Worcester Bosch/);
    expect(v0.find.faultCode).toBe('EA');
    expect(v0.suggested).toMatch(/EA/);
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, v0.suggested, 'Worcester Bosch Greenstar 30i');
    const v1 = (await getFaultFind(db, eng, f.id))!;
    expect(v1.state.facts.lockout).toBe('yes'); // from the fault code
    expect(v1.next).not.toBeNull();
    await answerFact(db, eng, f.id, 'ignition', 'no_light');
    await answerFact(db, eng, f.id, 'pressure', 'no');
    await enoughFacts(db, eng, f.id);
    await setChanges(db, p, eng, f.id, []);
    const v2 = (await getFaultFind(db, eng, f.id))!;
    expect(v2.stage).toBe('causes');
    const ids = v2.ranked.map((r) => r.cause.id);
    expect(ids.indexOf('gas_supply')).toBeLessThan(ids.indexOf('gas_valve'));

    await recordTest(db, eng, f.id, 'gas_supply', 'ok');
    const v3 = (await getFaultFind(db, eng, f.id))!;
    expect(v3.ranked.at(-1)!.cause.id).toBe('gas_supply');

    await confirmFix(db, eng, f.id, 'electrode', 'Replaced ignition electrode', 'Ignition electrode', T);
    const v4 = (await getFaultFind(db, eng, f.id))!;
    expect(v4.stage).toBe('done');
    expect(v4.note).toContain('Fix: Replaced ignition electrode');
    expect(v4.note).toContain('Gas supply – low inlet working pressure – tested OK');
    expect(v4.text).toBe('Found it – the ignition electrode had worn. All sorted and working safely now.');
    expect((await faultFindForEnquiry(db, eng, e.id))!.id).toBe(f.id);

    // Invoice lines from the parts.
    expect(await invoiceLines(db, eng, f.id)).toEqual(['Ignition electrode']);
    expect(v4.invoiceHref).toBe(`/inbox/invoices/new?ff=${f.id}`);

    // One-tap text, once.
    expect(await sendFoundText(db, p, eng, f.id, v4.text!, T)).toBe(true);
    expect(await sms('+447700900951')).toContain(v4.text);
    await expect(sendFoundText(db, p, eng, f.id, 'again', T)).rejects.toThrow(/Already/);
  });

  it('gets cleverer: a confirmed fix shows first next time on the same make and model', async () => {
    for (const phone of ['07700900952', '07700900953']) {
      const e = await enquiry({ rawPhone: phone });
      const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
      await passGate(f.id);
      await stateProblem(db, p, eng, f.id, 'EA lockout', 'Worcester Bosch Greenstar 30i');
      await enoughFacts(db, eng, f.id);
      await setChanges(db, p, eng, f.id, []);
      await confirmFix(db, eng, f.id, 'condensate', 'Cleared condensate trap', '', T);
    }
    const e = await enquiry({ rawPhone: '07700900954' });
    const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
    const v = (await getFaultFind(db, eng, f.id))!;
    expect(v.historyLine).toBe('Last 2 times on a Worcester Bosch Greenstar 30i with EA: blocked or frozen condensate');
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, 'EA lockout', 'Worcester Bosch Greenstar 30i');
    await enoughFacts(db, eng, f.id);
    await setChanges(db, p, eng, f.id, []);
    const r = (await getFaultFind(db, eng, f.id))!.ranked;
    expect(r[0].cause.id).toBe('condensate');
    expect(r[0].before).toBe(2);
    expect(seen.at(-1)!.history).toEqual([{ cause: 'Blocked or frozen condensate', times: 2 }]);
  });

  it('fills the gas record with the appliance, defects and remedial work', async () => {
    const e = await enquiry();
    await createCustomer(db, eng, { firstName: 'Sam', surname: 'Smith', phone: '07700900951', enquiryId: e.id }, { property: { address: '14 Manor Road', postcode: 'SE12 8AA' } });
    const f = await startFaultFind(db, eng, { enquiryId: e.id }, T);
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, 'No CH', 'Worcester Bosch Greenstar 30i');
    await enoughFacts(db, eng, f.id);
    await setChanges(db, p, eng, f.id, []);
    await confirmFix(db, eng, f.id, 'pump', 'Freed the pump', 'Pump', T);
    expect((await getFaultFind(db, eng, f.id))!.canRecord).toBe(true);
    const pre = await recordPrefill(db, eng, f.id);
    const doc = await startRecord(db, eng, { customerId: pre.customerId, propertyId: pre.propertyId, kind: 'service', appliance: pre.appliance }, T);
    const a = (await getRecord(db, eng.id, doc.id))!.record.appliances[0];
    expect(a).toMatchObject({ make: 'Worcester', model: 'Bosch Greenstar 30i', defects: 'Pump stuck or failed', remedial: 'Freed the pump – fitted Pump' });
    expect(a.safeToUse).toBeNull(); // nothing pre-ticked safe
  });

  it('works on its own for a job not in the app (from Paperwork)', async () => {
    const f = await startFaultFind(db, eng, {}, T);
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, 'Baxi 800: HW but no CH', 'Baxi 800');
    await answerFact(db, eng, f.id, 'service', 'ch_only');
    const v = (await getFaultFind(db, eng, f.id))!;
    expect(v.enquiry).toBeNull();
    expect(v.ranked.find((r) => r.cause.id === 'condensate')!.status).toBe('doesnt_fit');
  });

  it('no signal (advisor fails): the KT form still works without suggestions', async () => {
    p = { ...p, advisor: { name: 'down', causes: async () => { throw new Error('offline'); } } };
    const f = await startFaultFind(db, eng, {}, T);
    await passGate(f.id);
    await stateProblem(db, p, eng, f.id, 'No CH', null);
    const v = (await getFaultFind(db, eng, f.id))!;
    expect(v.stage).toBe('changes'); // nothing to narrow, straight on
    await setChanges(db, p, eng, f.id, []);
    expect((await getFaultFind(db, eng, f.id))!.ranked).toEqual([]);
  });
});

it('Gary can name a cause that isn’t on the list (and it counts next time)', async () => {
  p = { ...p, advisor: { name: 'down', causes: async () => { throw new Error('offline'); } } };
  const f = await startFaultFind(db, eng, {}, T);
  await passGate(f.id);
  await stateProblem(db, p, eng, f.id, 'No CH', 'Ideal Logic');
  await setChanges(db, p, eng, f.id, []);
  await expect(confirmFix(db, eng, f.id, 'other', 'Fixed', '', T)).rejects.toThrow(/Pick/);
  await confirmFix(db, eng, f.id, 'other', 'Replaced PCB fuse', 'PCB fuse', T, 'Blown PCB fuse');
  const v = (await getFaultFind(db, eng, f.id))!;
  expect(v.note).toContain('Blown PCB fuse – found');
  const g = await startFaultFind(db, eng, {}, T);
  await passGate(g.id);
  await stateProblem(db, p, eng, g.id, 'No CH', 'Ideal Logic');
  expect((await getFaultFind(db, eng, g.id))!.history).toEqual([{ causeId: 'own-blown-pcb-fuse', cause: 'Blown PCB fuse', times: 1 }]);
});
