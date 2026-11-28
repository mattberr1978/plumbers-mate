import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { fixedClock } from '@/domain/time';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { jobTypeFromDigit } from '@/domain/jobs';
import { answerphoneToggle, presetHours, PRESETS } from '@/domain/availability';
import * as voice from '@/server/voice';
import { insertEngineer } from '../helpers';

const END_WED = '2026-12-03T00:00:00.000Z';

describe('one Answerphone switch', () => {
  const s = DEFAULT_SETTINGS;
  it('in hours: turning the answerphone on means busy', () => {
    expect(answerphoneToggle(new Date('2026-12-02T16:00:00Z'), s)).toEqual({ answerphoneOn: false, nextMode: 'busy' });
  });
  it('outside hours: turning the answerphone off means free', () => {
    expect(answerphoneToggle(new Date('2026-12-02T10:00:00Z'), s)).toEqual({ answerphoneOn: true, nextMode: 'free' });
  });
  it('switching back just clears the override', () => {
    expect(answerphoneToggle(new Date('2026-12-02T16:00:00Z'), { ...s, override: { mode: 'busy', until: END_WED } })).toEqual({ answerphoneOn: true, nextMode: 'normal' });
    expect(answerphoneToggle(new Date('2026-12-02T10:00:00Z'), { ...s, override: { mode: 'free', until: END_WED } })).toEqual({ answerphoneOn: false, nextMode: 'normal' });
  });
});

describe('ready-made hours', () => {
  it('weekdays after 3pm', () => {
    expect(presetHours('weekdays')).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }]);
  });
  it('weekdays plus Saturday morning', () => {
    expect(presetHours('weekdays_sat')).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }, { days: [6], from: '09:00', to: '13:00' }]);
  });
  it('lists the presets with plain labels', () => {
    expect(PRESETS.map((p) => p.label)).toEqual(['Weekdays, 3pm–7pm', 'Weekdays 3pm–7pm, and Saturday 9am–1pm']);
  });
});

describe('shorter phone menu', () => {
  it('has three options', () => {
    expect(jobTypeFromDigit('1')).toBe('no_heat');
    expect(jobTypeFromDigit('2')).toBe('service_cert');
    expect(jobTypeFromDigit('3')).toBe('other');
    expect(jobTypeFromDigit('4')).toBeNull();
  });
});

describe('Gary only gets gas alerts straight away', () => {
  it('the no-heat alert is off by default', () => {
    expect(DEFAULT_SETTINGS.urgentAlert).toBe(false);
  });
});

describe('customers get one text, not three', () => {
  let db: Db; let p: Providers; let eng: Engineer;
  beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db, { businessNumber: '+447700900100', settings: { urgentAlert: false } }); });
  async function voicemail(words: string, digit: string, sid: string) {
    const menu = await voice.handleMenu(db, p, new URLSearchParams({ CallSid: `CA${sid}`, Digits: digit, To: '+447700900100' }), fixedClock('2026-12-02T10:00:00Z'), {});
    const job = menu.match(/job=(\w+)/)?.[1];
    const url = await putFakeRecording(p.files, sid, words);
    await voice.handleRecording(db, p, new URLSearchParams({ CallSid: `CA${sid}`, RecordingSid: sid, RecordingUrl: url, From: '+447700900123', To: '+447700900100' }), fixedClock('2026-12-02T10:00:00Z'), job ? { job } : {});
  }
  const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.to === '+447700900123');

  it('option 3 with a new boiler gets one text with the photo link and the postcode request', async () => {
    await voicemail("It's Tom, I need a new combi boiler please", '3', 'RE1');
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0].body).toContain('will call you back after 3pm today');
    expect(t[0].body).toContain('reply with your postcode');
    expect(t[0].body).toMatch(/\/i\/[\w-]+/);
    const [e] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(e.jobType).toBe('install');
  });

  it('option 3 for something else stays "other" with no photo link', async () => {
    await voicemail('Need a tap fixing SE9 4AB', '3', 'RE2');
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0].body).not.toMatch(/\/i\//);
    const [e] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(e.jobType).toBe('other');
  });
});

describe('ready-made hours are recognised after a database round-trip', () => {
  it('matches a preset whatever order the stored keys come back in', async () => {
    const { currentPreset } = await import('@/domain/availability');
    const fromDb = { ...DEFAULT_SETTINGS, answeringHours: [{ to: '19:00', days: [1, 2, 3, 4, 5], from: '15:00' }] };
    expect(currentPreset(fromDb as typeof DEFAULT_SETTINGS)).toBe('weekdays');
  });
});

describe('inbox labels never say "not sure"', () => {
  it('labels enquiries without a job type by how they came in', async () => {
    const { inboxLabel } = await import('@/server/inbox');
    expect(inboxLabel(null, 'missed_call')).toBe('Missed call');
    expect(inboxLabel(null, 'call')).toBe('Voicemail');
    expect(inboxLabel(null, 'sms')).toBe('Text message');
    expect(inboxLabel(null, 'web_form')).toBe('Website enquiry');
    expect(inboxLabel('install', 'call')).toBe('New boiler');
  });
});

describe('inbox order and short labels', () => {
  it('gas smell always comes first, and labels are short', async () => {
    const { listInbox } = await import('@/server/inbox');
    const db = await createTestDb();
    const eng = await insertEngineer(db);
    await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values([
      { engineerId: eng.id, source: 'call', jobType: 'no_heat', urgency: 1, phoneKind: 'mobile', installToken: 'o1', createdAt: new Date('2026-12-02T09:00:00Z') },
      { engineerId: eng.id, source: 'call', jobType: 'other', urgency: 5, phoneKind: 'mobile', installToken: 'o2', flags: ['gas_smell'], createdAt: new Date('2026-12-02T08:00:00Z') },
      { engineerId: eng.id, source: 'call', jobType: 'service_cert', urgency: 3, phoneKind: 'mobile', installToken: 'o3', createdAt: new Date('2026-12-02T09:30:00Z') },
    ]));
    const rows = await listInbox(db, eng.id, fixedClock('2026-12-02T15:00:00Z'));
    expect(rows.map((r) => r.jobLabel)).toEqual(['Other job', 'No heating', 'Service or certificate']);
  });
});
