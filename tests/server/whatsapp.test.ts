import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, messages, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { simulateSms, simulateWhatsApp } from '@/server/sim';
import { sendCustomerSms } from '@/server/enquiries';
import { listInbox, inboxLabel } from '@/server/inbox';
import { fixedClock } from '@/domain/time';
import { insertEngineer } from '../helpers';

const BIZ = '+447700900100';
const WED_10 = '2026-12-02T10:00:00.000Z';
const PNG = { name: 'boiler.png', type: 'image/png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) };

let db: Db; let p: Providers;
const make = (on: boolean) => insertEngineer(db, { businessNumber: BIZ, settings: { features: { whatsapp: on } } });
const rows = (eng: Engineer) => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const outTo = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to);

beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); });

describe('F1: WhatsApp in the simulator (whatsapp flag on)', () => {
  it('a WhatsApp message becomes an enquiry labelled WhatsApp, with the photo attached', async () => {
    const eng = await make(true);
    const sent = await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'Boiler showing F28, no heating. SE13 5AB', photos: [PNG] }, WED_10);
    expect(sent).toBe(true);
    const all = await rows(eng);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ source: 'whatsapp', postcode: 'SE13 5AB', customerPhone: '+447700900555' });
    expect(all[0].photoKeys).toHaveLength(1);
    expect(await p.files.get(all[0].photoKeys[0])).not.toBeNull();
    const msgs = await withTenant(db, eng.id, (tx) => tx.select().from(messages));
    expect(msgs.some((m) => m.direction === 'in' && m.enquiryId === all[0].id && m.body.includes('F28'))).toBe(true);
  });

  it('the reply goes out as WhatsApp in the outbox', async () => {
    await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'Can Gary service my boiler? SE13 5AB' }, WED_10);
    const out = await outTo('+447700900555');
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((r) => (r.payload as { channel?: string }).channel === 'whatsapp')).toBe(true);
  });

  it('later replies on a WhatsApp enquiry go as WhatsApp; texts stay texts', async () => {
    const eng = await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'Service please SE13 5AB' }, WED_10);
    await simulateSms(db, p, { From: '+447700900556', To: BIZ, Body: 'Service please SE3 7AA' }, WED_10);
    await db.delete(simOutbox);
    for (const e of await rows(eng)) await sendCustomerSms(db, p, eng, e, 'decline', 'Sorry, fully booked');
    expect((await outTo('+447700900555'))[0].payload).toMatchObject({ channel: 'whatsapp' });
    expect((await outTo('+447700900556'))[0].payload).not.toHaveProperty('channel');
  });

  it('a photo on its own still makes an enquiry', async () => {
    const eng = await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: '', photos: [PNG] }, WED_10);
    const all = await rows(eng);
    expect(all).toHaveLength(1);
    expect(all[0].photoKeys).toHaveLength(1);
  });

  it('a second message the same day attaches to the same enquiry, photos added', async () => {
    const eng = await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'No heating SE13 5AB', photos: [PNG] }, WED_10);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'Here is the data badge', photos: [PNG] }, '2026-12-02T10:05:00.000Z');
    const all = await rows(eng);
    expect(all).toHaveLength(1);
    expect(all[0].photoKeys).toHaveLength(2);
  });

  it('a file that is not a photo is refused', async () => {
    const eng = await make(true);
    await expect(simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'hi', photos: [{ name: 'x.svg', type: 'image/svg+xml', data: new Uint8Array([1]) }] }, WED_10)).rejects.toThrow(/isn.t a photo/);
    expect(await rows(eng)).toHaveLength(0);
  });

  it('STOP on WhatsApp opts the number out and sends nothing', async () => {
    const eng = await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'Stop' }, WED_10);
    expect(await withTenant(db, eng.id, (tx) => tx.select().from(optOuts))).toEqual([{ engineerId: eng.id, phone: '+447700900555' }]);
    expect(await outTo('+447700900555')).toHaveLength(0);
    expect(await rows(eng)).toHaveLength(0);
  });

  it('the inbox marks the row as WhatsApp', async () => {
    const eng = await make(true);
    await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'hello' }, WED_10);
    await simulateSms(db, p, { From: '+447700900556', To: BIZ, Body: 'hello' }, WED_10);
    const list = await listInbox(db, eng.id, fixedClock(WED_10));
    const all = await rows(eng);
    const byPhone = (n: string) => list.find((r) => r.id === all.find((e) => e.customerPhone === n)!.id)!;
    expect(byPhone('+447700900555').whatsapp).toBe(true);
    expect(byPhone('+447700900556').whatsapp).toBe(false);
    expect(inboxLabel(null, 'whatsapp')).toBe('WhatsApp message');
  });
});

describe('F1: whatsapp flag off', () => {
  it('a simulated WhatsApp message does nothing at all', async () => {
    const eng = await make(false);
    const sent = await simulateWhatsApp(db, p, { From: '+447700900555', To: BIZ, Body: 'No heating SE13 5AB', photos: [PNG] }, WED_10);
    expect(sent).toBe(false);
    expect(await rows(eng)).toHaveLength(0);
    expect(await db.select().from(simOutbox)).toHaveLength(0);
  });

  it('texts and their replies are exactly as before (no channel on the outbox row)', async () => {
    const eng = await make(false);
    await simulateSms(db, p, { From: '+447700900556', To: BIZ, Body: 'Service please SE3 7AA' }, WED_10);
    const out = await outTo('+447700900556');
    expect(out.length).toBeGreaterThan(0);
    for (const r of out) expect(r.payload).not.toHaveProperty('channel');
    const list = await listInbox(db, eng.id, fixedClock(WED_10));
    expect(list[0].whatsapp).toBe(false);
  });
});
