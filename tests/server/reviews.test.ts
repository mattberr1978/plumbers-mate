import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, optOuts, reviewRequests, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { FEATURES } from '@/domain/features';
import { fixedClock, nextMorning10 } from '@/domain/time';
import { createOrAttachEnquiry } from '@/server/enquiries';
import { closeEnquiry, declineEnquiry } from '@/server/inbox';
import { HoursFormSchema } from '@/server/settings';
import { runReviewRequests, scheduleReviewRequest } from '@/server/reviews';
import { insertEngineer } from '../helpers';

const LINK = 'https://g.page/r/example/review';
const NOW = fixedClock('2026-12-02T14:00:00Z');
let db: Db; let p: Providers;
const make = (features: Record<string, boolean> | undefined = { reviewRequest: true }, reviewLink = LINK) =>
  insertEngineer(db, { settings: { ...(features ? { features } : {}), reviewLink } });
async function enquiry(eng: Engineer, rawPhone: string) {
  const { enquiry: e } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone, text: 'service please' }, NOW);
  return e;
}
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.body.includes('Google review'));
const later = fixedClock('2026-12-03T10:01:00Z');
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); });

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.reviewRequest).toMatchObject({ demo: true, live: false });
});

describe('nextMorning10', () => {
  it('is 10:00 London the next day, across the clock change', () => {
    expect(nextMorning10(new Date('2026-12-02T14:00:00Z')).toISOString()).toBe('2026-12-03T10:00:00.000Z');
    expect(nextMorning10(new Date('2026-06-02T14:00:00Z')).toISOString()).toBe('2026-06-03T09:00:00.000Z');
    expect(nextMorning10(new Date('2026-03-28T12:00:00Z')).toISOString()).toBe('2026-03-29T09:00:00.000Z'); // clocks go forward that night
    expect(nextMorning10(new Date('2026-10-24T12:00:00Z')).toISOString()).toBe('2026-10-25T10:00:00.000Z'); // clocks go back that night
  });
});

describe('review request – on', () => {
  it('sends one text the next morning, not before', async () => {
    const eng = await make();
    const e = await enquiry(eng, '+447700900401');
    await closeEnquiry(db, eng.id, e.id);
    expect(await scheduleReviewRequest(db, eng, e.id, NOW)).toBe(true);
    expect(await runReviewRequests(db, p, fixedClock('2026-12-02T20:00:00Z'))).toBe(0);
    expect(await runReviewRequests(db, p, later)).toBe(1);
    expect(await runReviewRequests(db, p, later)).toBe(0); // idempotent
    expect(await texts()).toEqual([expect.objectContaining({ to: '+447700900401', body: `Thanks for choosing Gary Gas. If you've a minute, a quick Google review really helps a local engineer: ${LINK}` })]);
  });

  it('asks each phone number only once, ever', async () => {
    const eng = await make();
    const a = await enquiry(eng, '07700 900402');
    await closeEnquiry(db, eng.id, a.id);
    await scheduleReviewRequest(db, eng, a.id, NOW);
    await runReviewRequests(db, p, later);
    const b = await enquiry(eng, '07700 900402');
    await closeEnquiry(db, eng.id, b.id);
    expect(await scheduleReviewRequest(db, eng, b.id, fixedClock('2027-01-10T12:00:00Z'))).toBe(false);
    await runReviewRequests(db, p, fixedClock('2027-01-11T11:00:00Z'));
    expect(await texts()).toHaveLength(1);
  });

  it('never texts someone who said STOP', async () => {
    const eng = await make();
    const e = await enquiry(eng, '+447700900403');
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900403' }));
    await closeEnquiry(db, eng.id, e.id);
    await scheduleReviewRequest(db, eng, e.id, NOW);
    expect(await runReviewRequests(db, p, later)).toBe(0);
    expect(await texts()).toHaveLength(0);
  });

  it('never for a declined job', async () => {
    const eng = await make();
    const e = await enquiry(eng, '+447700900404');
    await declineEnquiry(db, p, eng, e.id);
    expect(await scheduleReviewRequest(db, eng, e.id, NOW)).toBe(true); // even if something queued it…
    expect(await runReviewRequests(db, p, later)).toBe(0); // …it is not sent, because the job isn't Done
    expect(await texts()).toHaveLength(0);
  });

  it('never when the job was reopened before the morning', async () => {
    const eng = await make();
    const e = await enquiry(eng, '+447700900405');
    await closeEnquiry(db, eng.id, e.id);
    await scheduleReviewRequest(db, eng, e.id, NOW);
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ status: 'open' }).where(eq(enquiries.id, e.id)));
    expect(await runReviewRequests(db, p, later)).toBe(0);
  });

  it('never for withheld numbers', async () => {
    const eng = await make();
    const e = await enquiry(eng, 'anonymous');
    await closeEnquiry(db, eng.id, e.id);
    expect(await scheduleReviewRequest(db, eng, e.id, NOW)).toBe(false);
  });

  it('does nothing while the review link is blank', async () => {
    const eng = await make({ reviewRequest: true }, '');
    const e = await enquiry(eng, '+447700900406');
    await closeEnquiry(db, eng.id, e.id);
    expect(await scheduleReviewRequest(db, eng, e.id, NOW)).toBe(false);
    expect(await runReviewRequests(db, p, later)).toBe(0);
  });

  it("keeps one engineer's customers separate from another's", async () => {
    const a = await make();
    const b = await make();
    const ea = await enquiry(a, '+447700900407');
    const eb = await enquiry(b, '+447700900407');
    await closeEnquiry(db, a.id, ea.id); await closeEnquiry(db, b.id, eb.id);
    expect(await scheduleReviewRequest(db, a, ea.id, NOW)).toBe(true);
    expect(await scheduleReviewRequest(db, b, eb.id, NOW)).toBe(true);
    expect(await runReviewRequests(db, p, later)).toBe(2);
  });
});

describe('review request – switched off', () => {
  it('queues and sends nothing, and touches no table', async () => {
    const eng = await make({ reviewRequest: false });
    const e = await enquiry(eng, '+447700900408');
    await closeEnquiry(db, eng.id, e.id);
    expect(await scheduleReviewRequest(db, eng, e.id, NOW)).toBe(false);
    expect(await runReviewRequests(db, p, later)).toBe(0);
    expect(await db.select().from(reviewRequests)).toHaveLength(0);
  });
});

describe('review link setting', () => {
  it('accepts blank or https links and rejects others', () => {
    const ok = (v: string) => HoursFormSchema.shape.reviewLink.safeParse(v).success;
    expect(ok('')).toBe(true);
    expect(ok(LINK)).toBe(true);
    expect(ok('javascript:alert(1)')).toBe(false);
    expect(ok('http://x.example')).toBe(false);
  });
});
