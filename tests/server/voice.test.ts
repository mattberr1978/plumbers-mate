import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { callLogs, enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { fixedClock } from '@/domain/time';
import * as voice from '@/server/voice';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
const WED_16 = fixedClock('2026-12-02T16:00:00Z');
const BIZ = '+447700900100';
const GARY = '+447700900200';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { businessNumber: BIZ, mobileNumber: GARY });
});

const form = (o: Record<string, string>) => new URLSearchParams(o);
const allEnquiries = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const customerSms = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to);

async function record(callSid: string, recSid: string, from: string, words: string, job = 'no_heat', clock = WED_10) {
  const url = await putFakeRecording(p.files, recSid, words);
  return voice.handleRecording(db, p, form({ CallSid: callSid, RecordingSid: recSid, RecordingUrl: url, From: from, To: BIZ }), clock, { job });
}

describe('voice webhooks', () => {
  it('during council hours goes straight to the menu with the gas safety line', async () => {
    const xml = await voice.handleIncoming(db, p, form({ CallSid: 'CA1', From: '+447700900123', To: BIZ }), WED_10);
    expect(xml).toContain('<Gather');
    expect(xml).toContain('If you smell gas, hang up and call 0800 111 999 now.');
    expect(xml).toContain('Press 1 for no heating or a leak');
    expect(xml).not.toContain('<Dial');
  });

  it('in answering hours rings Gary with call screening', async () => {
    const xml = await voice.handleIncoming(db, p, form({ CallSid: 'CA2', From: '+447700900123', To: BIZ }), WED_16);
    expect(xml).toContain('<Dial');
    expect(xml).toContain('timeout="20"');
    expect(xml).toContain(GARY);
    expect(xml).toContain('url="/api/voice/screen"');
  });

  it('screening asks Gary to press a key; pressing marks the call answered live', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA3', From: '+447700900123', To: BIZ }), WED_16);
    expect(await voice.handleScreen(db, p, form({ CallSid: 'CAchild', ParentCallSid: 'CA3', To: GARY }), WED_16)).toContain('press any key to take it');
    await voice.handleScreenResult(db, p, form({ CallSid: 'CAchild', ParentCallSid: 'CA3', Digits: '1' }), WED_16);
    const after = await voice.handleAfterDial(db, p, form({ CallSid: 'CA3', DialCallStatus: 'completed', To: BIZ }), WED_16);
    expect(after).toContain('<Hangup/>');
    const [log] = await withTenant(db, eng.id, (tx) => tx.select().from(callLogs));
    expect(log.answeredLive).toBe(true);
  });

  it('unanswered ring-through falls back to the menu', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA4', From: '+447700900123', To: BIZ }), WED_16);
    const after = await voice.handleAfterDial(db, p, form({ CallSid: 'CA4', DialCallStatus: 'no-answer', To: BIZ }), WED_16);
    expect(after).toContain('<Gather');
  });

  it('menu digit 3 (new boiler or anything else) records with job=other', async () => {
    const xml = await voice.handleMenu(db, p, form({ CallSid: 'CA5', Digits: '3', To: BIZ }), WED_10, {});
    expect(xml).toContain('<Record');
    expect(xml).toContain('job=other');
    expect(xml).toContain('Your message will be recorded.');
  });

  it('no digit replays the menu once, then records without a job type', async () => {
    const again = await voice.handleMenu(db, p, form({ CallSid: 'CA6', To: BIZ }), WED_10, {});
    expect(again).toContain('<Gather');
    const rec = await voice.handleMenu(db, p, form({ CallSid: 'CA6', To: BIZ }), WED_10, { attempt: '2' });
    expect(rec).toContain('<Record');
    expect(rec).not.toContain('job=no_heat');
  });

  it('a recording creates one enquiry and one ack even if Twilio retries', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA7', From: '+447700900123', To: BIZ }), WED_10);
    const xml = await record('CA7', 'RE7', '+447700900123', 'Mrs Patel SE9 4AB no heating');
    await record('CA7', 'RE7', '+447700900123', 'Mrs Patel SE9 4AB no heating');
    expect(xml).toContain('after 3pm today');
    const rows = await allEnquiries();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: 'call', jobType: 'no_heat', postcode: 'SE9 4AB', transcript: 'Mrs Patel SE9 4AB no heating' });
    expect(rows[0].recordingKey).toBe('recordings/RE7.txt');
    expect((await customerSms('+447700900123')).filter((r) => (r.payload as { body: string }).body.startsWith('Thanks'))).toHaveLength(1);
  });

  it('hang-up without a message creates a missed-call enquiry and texts the caller', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA8', From: '+447700900124', To: BIZ }), WED_10);
    await voice.handleStatus(db, p, form({ CallSid: 'CA8', CallStatus: 'completed', From: '+447700900124', To: BIZ }), WED_10);
    await voice.handleStatus(db, p, form({ CallSid: 'CA8', CallStatus: 'completed', From: '+447700900124', To: BIZ }), WED_10);
    const rows = await allEnquiries();
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe('missed_call');
    const texts = await customerSms('+447700900124');
    expect(texts).toHaveLength(1);
    expect((texts[0].payload as { body: string }).body).toMatch(/^Sorry we missed you/);
  });

  it('status after a recorded message does not create a second enquiry', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA9', From: '+447700900125', To: BIZ }), WED_10);
    await record('CA9', 'RE9', '+447700900125', 'SE3 7AA service please', 'service_cert');
    await voice.handleStatus(db, p, form({ CallSid: 'CA9', CallStatus: 'completed', From: '+447700900125', To: BIZ }), WED_10);
    expect(await allEnquiries()).toHaveLength(1);
  });

  it('status after a live answered call creates nothing', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA10', From: '+447700900126', To: BIZ }), WED_16);
    await voice.handleScreenResult(db, p, form({ CallSid: 'CAc', ParentCallSid: 'CA10', Digits: '5' }), WED_16);
    await voice.handleStatus(db, p, form({ CallSid: 'CA10', CallStatus: 'completed', From: '+447700900126', To: BIZ }), WED_16);
    expect(await allEnquiries()).toHaveLength(0);
  });

  it('withheld caller who hangs up still creates an enquiry, with no SMS', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CA11', From: 'anonymous', To: BIZ }), WED_10);
    await voice.handleStatus(db, p, form({ CallSid: 'CA11', CallStatus: 'completed', From: 'anonymous', To: BIZ }), WED_10);
    const rows = await allEnquiries();
    expect(rows).toHaveLength(1);
    expect(rows[0].phoneKind).toBe('withheld');
    expect((await db.select().from(simOutbox)).filter((r) => r.kind === 'sms')).toHaveLength(0);
  });

  it('unknown business number is not in service', async () => {
    const xml = await voice.handleIncoming(db, p, form({ CallSid: 'CA12', From: '+447700900123', To: '+447700999999' }), WED_10);
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Say>This number is not in service.</Say><Hangup/></Response>');
  });

  it('bridge-answer connects Gary to the customer from the business number', async () => {
    const [e] = await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 1, phoneKind: 'mobile', customerPhone: '+447700900123', installToken: 'tok' }).returning());
    const xml = await voice.handleBridgeAnswer(db, p, form({ CallSid: 'CAb' }), WED_16, { enquiry: e.id, engineer: eng.id });
    expect(xml).toContain(`callerId="${BIZ}"`);
    expect(xml).toContain('<Number>+447700900123</Number>');
    const [after] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(after.callbackAt?.toISOString()).toBe('2026-12-02T16:00:00.000Z');
  });

  it('escapes XML in spoken text', () => {
    expect(voice.say('Tom & Jerry <Plumbing>')).toBe('<Say>Tom &amp; Jerry &lt;Plumbing&gt;</Say>');
  });
});
