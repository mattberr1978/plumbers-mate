import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, messages, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { handleInboundSms } from '@/server/sms';
import { createOrAttachEnquiry, enrichEnquiry, acknowledge, sendCustomerSms } from '@/server/enquiries';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
const WED_11 = fixedClock('2026-12-02T11:00:00Z');
const BIZ = '+447700900100';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { businessNumber: BIZ });
});

const inbound = (from: string, body: string, sid: string, clock = WED_11) =>
  handleInboundSms(db, p, new URLSearchParams({ From: from, To: BIZ, Body: body, MessageSid: sid }), clock);
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const texts = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to);

describe('inbound SMS', () => {
  it('a postcode reply fills in the open enquiry instead of creating a new one', async () => {
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: '07700900123', text: 'new boiler please' }, WED_10);
    await acknowledge(db, p, eng, await enrichEnquiry(db, p, eng, enquiry.id), WED_10);
    const before = (await texts('+447700900123')).length;
    const xml = await inbound('+447700900123', 'SE3 7AA', 'SM1');
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ postcode: 'SE3 7AA', areaName: 'Blackheath', travelMinutes: 14 });
    expect((await texts('+447700900123')).length).toBe(before);
  });

  it('a new number texting creates an sms enquiry and gets an ack', async () => {
    await inbound('+447700900130', 'Hi, can Gary service my boiler? SE13 5AB', 'SM2');
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ source: 'sms', postcode: 'SE13 5AB' });
    expect((await texts('+447700900130')).some((t) => (t.payload as { body: string }).body.startsWith('Thanks'))).toBe(true);
  });

  it('STOP opts the number out and sends nothing', async () => {
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: '07700900123', text: 'SE9 4AB' }, WED_10);
    await inbound('+447700900123', '  stop ', 'SM3');
    const opted = await withTenant(db, eng.id, (tx) => tx.select().from(optOuts));
    expect(opted).toEqual([{ engineerId: eng.id, phone: '+447700900123' }]);
    expect(await texts('+447700900123')).toHaveLength(0);
    expect(await sendCustomerSms(db, p, eng, enquiry, 'decline', 'bye')).toBe(false);
    expect(await rows()).toHaveLength(1);
  });

  it.each(['Stop.', 'stop please', 'STOP!', 'Stop, thanks'])('"%s" counts as STOP', async (body) => {
    await inbound('+447700900124', body, `SMX-${body}`);
    const opted = await withTenant(db, eng.id, (tx) => tx.select().from(optOuts));
    expect(opted).toEqual([{ engineerId: eng.id, phone: '+447700900124' }]);
    expect(await rows()).toHaveLength(0);
  });

  it('a message that only contains the word later is not an opt-out', async () => {
    await inbound('+447700900125', 'please do not stop the boiler SE9 4AB', 'SMY');
    expect(await withTenant(db, eng.id, (tx) => tx.select().from(optOuts))).toHaveLength(0);
  });

  it('a retried MessageSid is stored once', async () => {
    await inbound('+447700900131', 'hello SE9 4AB', 'SM4');
    await inbound('+447700900131', 'hello SE9 4AB', 'SM4');
    const msgs = await withTenant(db, eng.id, (tx) => tx.select().from(messages));
    expect(msgs.filter((m) => m.direction === 'in')).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
  });

  it('ignores texts to unknown numbers', async () => {
    const xml = await handleInboundSms(db, p, new URLSearchParams({ From: '+447700900123', To: '+447700999999', Body: 'hi', MessageSid: 'SM5' }), WED_11);
    expect(xml).toContain('<Response>');
    expect(await rows()).toHaveLength(0);
  });
});
