import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { type IntakeInput, createOrAttachEnquiry, enrichEnquiry, acknowledge, markEventProcessed, findEngineerByNumber, sendCustomerSms } from '@/server/enquiries';
import { insertEngineer } from '../helpers';

const WED_10 = '2026-12-02T10:00:00Z';
const WED_12 = '2026-12-02T12:00:00Z';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { businessNumber: '+447700900100', mobileNumber: '+447700900200', settings: { urgentAlert: true } });
});

const sms = async () => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms').map((r) => r.payload as { to: string; body: string });

async function intake(rawPhone: string, extra: Partial<Omit<IntakeInput, "rawPhone" | "source"> & { source?: IntakeInput["source"] }> = {}, at = WED_10) {
  const clock = fixedClock(at);
  const { enquiry, created } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone, ...extra }, clock);
  const enriched = await enrichEnquiry(db, p, eng, enquiry.id);
  await acknowledge(db, p, eng, enriched, clock);
  return { enquiry: enriched, created };
}

describe('enquiry service', () => {
  it('finds the engineer by business number', async () => {
    expect((await findEngineerByNumber(db, '+447700900100'))?.id).toBe(eng.id);
    expect(await findEngineerByNumber(db, '+447700999999')).toBeNull();
  });

  it('creates, enriches and acknowledges a mobile caller', async () => {
    const { enquiry, created } = await intake('07700900123', { jobType: 'no_heat', text: 'Mrs Patel SE9 4AB no heating' });
    expect(created).toBe(true);
    expect(enquiry).toMatchObject({ urgency: 1, postcode: 'SE9 4AB', outcode: 'SE9', areaName: 'Eltham', travelMinutes: 15, customerPhone: '+447700900123', phoneKind: 'mobile' });
    const out = await sms();
    const ack = out.find((m) => m.to === '+447700900123');
    expect(ack?.body).toContain('after 3pm today');
    expect(ack?.body).toContain('0800 111 999');
    const alert = out.find((m) => m.to === '+447700900200');
    expect(alert?.body).toMatch(/^URGENT no heat/);
    expect(alert?.body).toContain('SE9');
  });

  it('second contact within 24h attaches and does not re-ack', async () => {
    const first = await intake('07700900123', { jobType: 'no_heat', text: 'Mrs Patel SE9 4AB' });
    const second = await intake('+447700900123', { jobType: 'install', text: 'also want a quote' }, WED_12);
    expect(second.created).toBe(false);
    expect(second.enquiry.id).toBe(first.enquiry.id);
    expect(second.enquiry.urgency).toBe(1);
    expect(second.enquiry.transcript).toContain('Mrs Patel');
    expect(second.enquiry.transcript).toContain('also want a quote');
    const acks = (await sms()).filter((m) => m.to === '+447700900123' && m.body.startsWith('Thanks'));
    expect(acks).toHaveLength(1);
  });

  it('a contact more than 24h later creates a new enquiry', async () => {
    const first = await intake('07700900123', { text: 'SE9 4AB' });
    const later = await intake('07700900123', { text: 'SE9 4AB again' }, '2026-12-03T11:00:00Z');
    expect(later.created).toBe(true);
    expect(later.enquiry.id).not.toBe(first.enquiry.id);
  });

  it('withheld caller creates an enquiry with no SMS', async () => {
    const a = await intake('anonymous', { text: 'SE9 4AB' });
    const b = await intake('anonymous', { text: 'SE3 7AA' });
    expect(a.enquiry.phoneKind).toBe('withheld');
    expect(a.enquiry.customerPhone).toBeNull();
    expect(b.enquiry.id).not.toBe(a.enquiry.id);
    expect((await sms()).filter((m) => m.to !== '+447700900200')).toHaveLength(0);
  });

  it('landline caller gets no SMS', async () => {
    const { enquiry } = await intake('020 8318 1234', { jobType: 'service_cert', text: 'SE12 8AB' });
    expect(enquiry.phoneKind).toBe('landline');
    expect(await sms()).toHaveLength(0);
  });

  it('missing postcode triggers a postcode request; install triggers the photo link', async () => {
    const { enquiry } = await intake('07700900123', { jobType: 'install', text: 'Tom, new combi please' });
    expect(enquiry.postcode).toBeNull();
    const bodies = (await sms()).filter((m) => m.to === '+447700900123').map((m) => m.body);
    expect(bodies).toHaveLength(1); // one combined text, not three
    expect(bodies[0]).toContain('reply with your postcode');
    expect(bodies[0]).toContain(`/i/${enquiry.installToken}`);
  });

  it('opted-out numbers are never texted', async () => {
    const { enquiry } = await intake('07700900123', { text: 'SE9 4AB' });
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900123' }));
    expect(await sendCustomerSms(db, p, eng, enquiry, 'decline', 'bye')).toBe(false);
  });

  it('markEventProcessed is idempotent', async () => {
    expect(await markEventProcessed(db, 'CA123')).toBe(true);
    expect(await markEventProcessed(db, 'CA123')).toBe(false);
  });

  it('stores enquiries under the engineer only', async () => {
    await intake('07700900123', { text: 'SE9 4AB' });
    const other = await insertEngineer(db);
    expect(await withTenant(db, other.id, (tx) => tx.select().from(enquiries))).toHaveLength(0);
  });
});
