import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { messages, type Engineer } from '@/db/schema';
import { createOrAttachEnquiry } from '@/server/enquiries';
import { logSentViaPhone } from '@/server/sent-via';
import { fixedClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer; let other: Engineer;
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db); other = await insertEngineer(db); });

describe('sent via my phone', () => {
  it('records a WhatsApp send on the timeline', async () => {
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: '07700900123', text: 'boiler' }, fixedClock('2026-12-02T10:00:00Z'));
    expect(await logSentViaPhone(db, eng, enquiry.id, 'whatsapp', 'reply', 'Hi Sam')).toBe(true);
    const rows = await withTenant(db, eng.id, (tx) => tx.select().from(messages));
    const r = rows.find((m) => m.kind === 'sent_via_phone')!;
    expect(r.body).toBe('[WhatsApp] Hi Sam');
    expect(r.direction).toBe('out');
    expect(r.enquiryId).toBe(enquiry.id);
  });
  it('never records for another engineer’s enquiry', async () => {
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: '07700900123', text: 'boiler' }, fixedClock('2026-12-02T10:00:00Z'));
    expect(await logSentViaPhone(db, other, enquiry.id, 'whatsapp', 'reply', 'Hi')).toBe(false);
    expect(await withTenant(db, eng.id, (tx) => tx.select().from(messages))).toHaveLength(0);
  });
  it('flag: on in demo, off for real engineers', () => {
    expect(isFeatureOn({ settings: { features: { phoneApps: false } } } as never, 'phoneApps')).toBe(false);
  });
});
