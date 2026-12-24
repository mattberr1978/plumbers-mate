import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { simOutbox } from '@/db/schema';
import { createFakeProviders, resolveProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';

let db: Db;
beforeEach(async () => { db = await createTestDb(); });

describe('fake providers', () => {
  it('messenger writes the outbox', async () => {
    const p = createFakeProviders(db);
    const res = await p.messenger.send({ from: '+447700900100', to: '+447700900123', body: 'hello' });
    expect(res.sid).toMatch(/^SMfake_/);
    const rows = await db.select().from(simOutbox);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('sms');
    expect(rows[0].payload).toMatchObject({ to: '+447700900123', body: 'hello' });
  });

  it('telephony writes a bridged call to the outbox', async () => {
    const p = createFakeProviders(db);
    const res = await p.telephony.startBridgedCall({ engineerMobile: '+447700900200', customer: '+447700900123', callerId: '+447700900100', enquiryId: 'e1' });
    expect(res.callSid).toMatch(/^CAfake_/);
    const rows = await db.select().from(simOutbox);
    expect(rows[0]).toMatchObject({ kind: 'call', payload: { enquiryId: 'e1' } });
  });

  it('travel time comes from the SE12 table', async () => {
    const p = createFakeProviders(db);
    expect(await p.travel.minutesFrom('SE12', 'SE9 4AB')).toBe(15);
    expect(await p.travel.minutesFrom('SE12', 'SE3')).toBe(14);
    expect(await p.travel.minutesFrom('SE12', 'ZZ1 1ZZ')).toBeNull();
    expect(await p.travel.minutesFrom('N1', 'SE9 4AB')).toBeNull();
  });

  it('travel between two areas is a demo estimate, 5 minutes within one area, null when unknown', async () => {
    const p = createFakeProviders(db);
    expect(await p.travel.minutesBetween('SE9', 'SE9')).toBe(5);
    expect(await p.travel.minutesBetween('SE13', 'SE9')).toBe(await p.travel.minutesBetween('SE9', 'SE13'));
    expect(await p.travel.minutesBetween('SE13', 'SE1')).toBeGreaterThan(5);
    expect(await p.travel.minutesBetween('SE13', 'ZZ1')).toBeNull();
  });

  it('postcode lookup normalises and names the area', async () => {
    const p = createFakeProviders(db);
    expect(await p.postcodes.lookup('se9 4ab')).toEqual({ postcode: 'SE9 4AB', outcode: 'SE9', areaName: 'Eltham' });
    expect(await p.postcodes.lookup('nonsense')).toBeNull();
  });

  it('file store round-trips bytes', async () => {
    const p = createFakeProviders(db);
    const key = `test/${Date.now()}.bin`;
    await p.files.put(key, new Uint8Array([1, 2, 3]), 'application/octet-stream');
    const got = await p.files.get(key);
    expect(Array.from(got!.data)).toEqual([1, 2, 3]);
    expect(got!.contentType).toBe('application/octet-stream');
    await p.files.delete(key);
    expect(await p.files.get(key)).toBeNull();
  });

  it('transcriber returns the simulated speech', async () => {
    const p = createFakeProviders(db);
    const url = await putFakeRecording(p.files, 'RE123', 'Mrs Patel SE9 4AB');
    expect(await p.transcriber.transcribe(url)).toBe('Mrs Patel SE9 4AB');
  });

  it('refuses unknown provider modes', () => {
    expect(() => resolveProviders(db, 'carrier-pigeon')).toThrow(/not supported/);
  });
});
