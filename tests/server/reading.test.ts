import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { fixedClock } from '@/domain/time';
import * as voice from '@/server/voice';
import { submitWebEnquiry } from '@/server/webform';
import { insertEngineer } from '../helpers';

const BIZ = '+447700900100';
const WED_10 = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db, { businessNumber: BIZ, mobileNumber: '+447700900200' }); });
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
async function voicemail(from: string, words: string, sid: string, job = 'no_heat') {
  const url = await putFakeRecording(p.files, sid, words);
  await voice.handleRecording(db, p, new URLSearchParams({ CallSid: `CA${sid}`, RecordingSid: sid, RecordingUrl: url, From: from, To: BIZ }), WED_10, { job });
}

describe('readings stored on enquiries', () => {
  it('a voicemail gets name, address, summary, boiler and flags', async () => {
    await voicemail('+447700900123', "Hi it's Mrs Patel, 14 Manor Road SE9 4AB, my Worcester combi isn't firing, no heating or hot water since this morning", 'RE1');
    const [e] = await rows();
    expect(e).toMatchObject({ customerName: 'Mrs Patel', address: '14 Manor Road', postcode: 'SE9 4AB', boilerMake: 'Worcester Bosch', flags: ['no_heat'] });
    expect(e.summary).toMatch(/^Worcester combi/);
  });

  it('a postcode found only by the reader still gets enriched', async () => {
    await voicemail('+447700900124', "This is Tom Reed at 3 Hill Road, it's S E 3 7 A A, need a service", 'RE2', 'service_cert');
    const [e] = await rows();
    expect(e).toMatchObject({ postcode: 'SE3 7AA', areaName: 'Blackheath', travelMinutes: 14 });
  });

  it('never overwrites a name the customer typed on the website', async () => {
    await submitWebEnquiry(db, p, eng, { name: 'Priya Shah', phone: '07700 900140', postcode: 'SE13 5AB', jobType: 'service_cert', message: "it's Sam here, annual service please" }, WED_10);
    const [e] = await rows();
    expect(e.customerName).toBe('Priya Shah');
    expect(e.summary).toMatch(/annual service/i);
  });

  it('a gas smell texts Gary exactly once', async () => {
    await voicemail('+447700900125', 'I can smell gas in the hallway SE9 4AB', 'RE3', 'other');
    await voicemail('+447700900125', 'Me again, still smell gas', 'RE4', 'other');
    const toGary = (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.to === '+447700900200' && m.body.startsWith('GAS SMELL'));
    expect(toGary).toHaveLength(1);
    expect(toGary[0].body).toContain('0800 111 999');
    const [e] = await rows();
    expect(e.flags).toContain('gas_smell');
  });

  it('an inbound text is read too', async () => {
    const { simulateSms } = await import('@/server/sim');
    await simulateSms(db, p, { From: '+447700900126', To: BIZ, Body: 'Hi this is Dave, my Vaillant is leaking, SE6 2AA' }, '2026-12-02T10:00:00Z');
    const [e] = await rows();
    expect(e).toMatchObject({ customerName: 'Dave', boilerMake: 'Vaillant', flags: ['leak'] });
  });
});
