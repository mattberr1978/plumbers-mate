import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { listInbox } from '@/server/inbox';
import { HoursFormSchema, hoursFormFrom, mergeSettings, saveHours } from '@/server/settings';
import * as voice from '@/server/voice';
import { insertEngineer } from '../helpers';

const BIZ = '+447700900100';
const WED_10 = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers;
const make = (features: Record<string, boolean> | undefined, settings: object = {}) =>
  insertEngineer(db, { businessNumber: BIZ, mobileNumber: '+447700900200', settings: { ...settings, ...(features ? { features } : {}) } });
const rows = (eng: Engineer) => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
async function voicemail(eng: Engineer, from: string, words: string, sid: string, job = 'other') {
  const url = await putFakeRecording(p.files, sid, words);
  await voice.handleRecording(db, p, new URLSearchParams({ CallSid: `CA${sid}`, RecordingSid: sid, RecordingUrl: url, From: from, To: BIZ }), WED_10, { job });
}
const bigTexts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.to === '+447700900200' && m.body.startsWith('BIG JOB'));
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); });

it('is registered as a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.bigJobAlert).toMatchObject({ demo: true, live: false });
});

describe('big job alert – switched on', () => {
  it('texts Gary once, with the job, area and link', async () => {
    const eng = await make({ bigJobAlert: true });
    await voicemail(eng, '+447700900301', 'Hi it\'s Dave, I want a quote for a new combi boiler, 5 Hill Road SE3 7AA', 'BJ1');
    await voicemail(eng, '+447700900301', 'Me again about that new combi boiler quote', 'BJ2');
    const texts = await bigTexts();
    expect(texts).toHaveLength(1);
    expect(texts[0].body).toMatch(/^BIG JOB: new combi quote, SE3 Blackheath\. \S+\/inbox\//);
    const [e] = await rows(eng);
    expect(e.flags).toContain('big_job');
  });

  it('does not text for ordinary jobs', async () => {
    const eng = await make({ bigJobAlert: true });
    await voicemail(eng, '+447700900302', 'Boiler needs its annual service, SE3 7AA', 'BJ3', 'service_cert');
    expect(await bigTexts()).toHaveLength(0);
  });

  it('respects the "text me about big jobs" switch, but still flags the job', async () => {
    const eng = await make({ bigJobAlert: true }, { bigJobAlert: false });
    await voicemail(eng, '+447700900303', 'Quote for a new boiler please SE3 7AA', 'BJ4');
    expect(await bigTexts()).toHaveLength(0);
    expect((await rows(eng))[0].flags).toContain('big_job');
  });

  it('is on by default for an engineer who has never touched the setting', async () => {
    const eng = await make({ bigJobAlert: true });
    expect(eng.settings.bigJobAlert).toBe(true);
  });

  it('sorts gas smells, then big jobs, then no heat', async () => {
    const eng = await make({ bigJobAlert: true });
    await voicemail(eng, '+447700900304', 'No heating at all, SE3 7AA', 'BJ5', 'no_heat');
    await voicemail(eng, '+447700900305', 'Want a new boiler quote SE3 7AA', 'BJ6');
    await voicemail(eng, '+447700900306', 'I can smell gas SE3 7AA', 'BJ7');
    const list = await listInbox(db, eng.id, WED_10);
    expect(list.map((r) => [r.flags.includes('gas_smell'), r.bigJob])).toEqual([[true, false], [false, true], [false, false]]);
  });
});

describe('safety first ordering', () => {
  const order = async (eng: Engineer) => (await listInbox(db, eng.id, WED_10)).map((r) => (r.flags.includes('gas_smell') ? 'gas' : r.flags.includes('vulnerable') || r.flags.includes('no_heat') ? 'safety' : r.bigJob ? 'big' : 'other'));
  it('puts gas, then big jobs, then vulnerable/no heat, then the rest', async () => {
    const eng = await make({ bigJobAlert: true });
    await voicemail(eng, '+447700900310', 'Want a new boiler quote SE3 7AA', 'SF1');
    await voicemail(eng, '+447700900311', 'My mum is 84 and has no heating or hot water, SE3 7AA', 'SF2');
    await voicemail(eng, '+447700900312', 'I can smell gas SE3 7AA', 'SF3');
    await voicemail(eng, '+447700900313', 'Tap dripping SE3 7AA', 'SF4');
    expect(await order(eng)).toEqual(['gas', 'big', 'safety', 'other']);
  });
  it('a big job comes before a no-heat enquiry, but gas smell stays top', async () => {
    const eng = await make({ bigJobAlert: true });
    await voicemail(eng, '+447700900314', 'No heating at all, SE3 7AA', 'SF5', 'no_heat');
    await voicemail(eng, '+447700900315', 'Want a new boiler quote SE3 7AA', 'SF6');
    expect((await order(eng))).toEqual(['big', 'safety']);
  });
  it('with the flag off the order is as it was before big jobs existed', async () => {
    const eng = await make({ bigJobAlert: false });
    await voicemail(eng, '+447700900316', 'Tap dripping SE3 7AA', 'SF7');
    await voicemail(eng, '+447700900317', 'I can smell gas SE3 7AA', 'SF8');
    await voicemail(eng, '+447700900318', 'No heating at all, SE3 7AA', 'SF9', 'no_heat');
    const list = await listInbox(db, eng.id, WED_10);
    expect(list[0].flags).toContain('gas_smell');
    const rest = list.slice(1).map((r) => r.urgency);
    expect(rest).toEqual([...rest].sort((a, b) => a - b));
  });
});

describe('big job alert – switched off', () => {
  it('behaves exactly as before: no text, no flag, no ordering change', async () => {
    const eng = await make({ bigJobAlert: false });
    await voicemail(eng, '+447700900307', 'No heating at all, SE3 7AA', 'BJ8', 'no_heat');
    await voicemail(eng, '+447700900308', 'Want a new boiler quote SE3 7AA', 'BJ9');
    expect(await bigTexts()).toHaveLength(0);
    expect((await rows(eng)).every((e) => !e.flags.includes('big_job'))).toBe(true);
    const list = await listInbox(db, eng.id, WED_10);
    expect(list.every((r) => !r.bigJob && !r.flags.includes('big_job'))).toBe(true);
    // the urgent no-heat call stays first, as before
    expect(list[0].summary).toMatch(/no heating/i);
  });
});

describe('big job setting', () => {
  it('saves only when the form includes the switch', async () => {
    const eng = await make({ bigJobAlert: true });
    const form = hoursFormFrom(eng.settings);
    expect(form.bigJobAlert).toBe(true);
    await saveHours(db, eng.id, { ...form, bigJobAlert: false });
    expect((await (await import('@/server/enquiries')).findEngineerById(db, eng.id))!.settings.bigJobAlert).toBe(false);
    await saveHours(db, eng.id, { ...form, bigJobAlert: undefined });
    expect((await (await import('@/server/enquiries')).findEngineerById(db, eng.id))!.settings.bigJobAlert).toBe(false);
    expect(HoursFormSchema.safeParse({ ...form, bigJobAlert: undefined }).success).toBe(true);
    void mergeSettings;
  });
});
