import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { eq } from 'drizzle-orm';
import { bookings, customers, documents, engineers, enquiries, simOutbox, type Engineer, type Enquiry } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { GuestError, inviteGuest } from '@/server/guests';
import { addTask, setTaskDone, listTasks } from '@/server/job-tasks';
import { getViewerDocument, getViewerPage, inviteViewer, removeViewer, viewerCanSeeFile } from '@/server/job-viewers';
import { ROLES, ROLE_SEES, timelineFor } from '@/domain/job-hub';
import { insertEngineer } from '../helpers';

const NOW = fixedClock('2026-12-07T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let job: Enquiry; let customerId: string;
const tokenOf = (link: string) => link.split('/s/')[1];
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });

async function addDoc(type: string, number: string, over: Partial<typeof documents.$inferInsert> = {}, content: Record<string, unknown> = {}) {
  const [d] = await withTenant(db, eng.id, (tx) => tx.insert(documents).values({
    engineerId: eng.id, type, number, customerName: 'Jo Customer', customerPhone: '+447700900555', status: 'sent',
    content: { customerId, ...content }, keepUntil: new Date('2030-01-01'), createdAt: new Date('2026-12-06T10:00:00Z'), ...over,
  }).returning());
  return d;
}

beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { jobGuests: true, jobTasks: true, jobViewers: true } } });
  const [c] = await withTenant(db, eng.id, (tx) => tx.insert(customers).values({ engineerId: eng.id, name: 'Jo Customer', phone: '+447700900555', email: 'jo@example.com' }).returning());
  customerId = c.id;
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: '+447700900555', customerName: 'Jo Customer', jobType: 'other', installToken: `v-${Math.random()}`, address: '4 Elm Road, Lee', postcode: 'SE12 9XX', customerId, createdAt: new Date('2026-12-01T09:00:00Z') }).returning(),
  );
  job = row;
});

const invite = (role: string, extra: { phone?: string; email?: string } = {}) => inviteViewer(db, p, eng, job.id, { role, name: 'Vic Viewer', ...extra }, NOW);

describe('role rules', () => {
  it('roles are the six exact keys and the table matches the plan', () => {
    expect([...ROLES]).toEqual(['landlord', 'agent', 'council', 'homeowner', 'solicitor', 'estate_agent']);
    expect(ROLE_SEES.solicitor).toEqual({ prices: false, tenant: false, photos: false, documents: 'certificates' });
    expect(ROLE_SEES.homeowner.tenant).toBe(false);
    expect(ROLE_SEES.landlord.prices).toBe('if_bill_payer');
  });

  it('timeline labels in order', () => {
    const t = (x: string) => new Date(x);
    const steps = timelineFor({ receivedAt: t('2026-12-01T09:00:00Z'), bookedDate: '2026-12-10', today: '2026-12-07', startedAt: t('2026-12-10T10:00:00Z'), tasksDone: [{ trade: 'Builder', at: t('2026-12-10T12:00:00Z') }], certificatesAt: t('2026-12-10T13:00:00Z'), completeAt: t('2026-12-11T09:00:00Z') });
    expect(steps.map((s) => s.label)).toEqual(['Job received', 'Booked for Thu 10 Dec', 'In progress', 'Builder done', 'Certificates issued', 'Complete']);
    const early = timelineFor({ receivedAt: t('2026-12-01T09:00:00Z'), bookedDate: null, today: '2026-12-07', startedAt: null, tasksDone: [], certificatesAt: null, completeAt: null });
    expect(early.map((s) => [s.label, s.at !== null])).toEqual([['Job received', true], ['In progress', false], ['Certificates issued', false], ['Complete', false]]);
  });
});

describe('inviting viewers', () => {
  it('texts the exact invite from the business number', async () => {
    const r = await invite('landlord', { phone: '07700 900971' });
    expect(r.texted).toBe(true);
    const t = (await texts())[0];
    expect(t.to).toBe('+447700900971');
    expect(t.body).toBe(`Gary Gas has shared the progress of the job at 4 Elm Road, SE12 9XX with you: ${r.link}`);
  });
  it('without a mobile the viewer is saved and Gary copies the link', async () => {
    const r = await invite('solicitor');
    expect(r.texted).toBe(false);
    expect(r.link).toContain('/s/');
  });
  it('refuses a 6th, a bad role and the flag off', async () => {
    for (let i = 0; i < 5; i++) await invite('agent');
    await expect(invite('agent')).rejects.toThrow(GuestError);
    await expect(invite('plumber')).rejects.toThrow(GuestError);
    const off = await insertEngineer(db, { settings: { features: { jobViewers: false } } });
    await expect(inviteViewer(db, p, off, job.id, { role: 'agent', name: 'x' }, NOW)).rejects.toThrow(GuestError);
  });
  it('flag off: existing links stop working', async () => {
    const r = await invite('agent');
    expect(await getViewerPage(db, tokenOf(r.link), NOW)).not.toBeNull();
    await db.update(engineers).set({ settings: { ...eng.settings, features: { ...eng.settings.features, jobViewers: false } } }).where(eq(engineers.id, eng.id));
    expect(await getViewerPage(db, tokenOf(r.link), NOW)).toBeNull();
  });
});

describe('what each role sees', () => {
  it('solicitor page has certificates and nothing priced or personal', async () => {
    await addDoc('gas_safety_record', 'GSR-0001');
    await addDoc('warning_notice', 'WN-0001');
    await addDoc('invoice', 'INV-0001', {}, { totalPence: 12000 });
    const r = await invite('solicitor', { phone: '07700 900555' }); // even the customer's own number: solicitors never get prices
    const page = (await getViewerPage(db, tokenOf(r.link), NOW))!;
    const json = JSON.stringify(page);
    expect(page.documents.map((d) => d.number)).toEqual(['GSR-0001']);
    expect(json).not.toMatch(/£|INV-|Jo Customer|900555/);
    expect(page.prices).toEqual([]);
    expect(page.tenant).toBeNull();
  });

  it('landlord who is the bill payer sees the invoice total', async () => {
    await addDoc('invoice', 'INV-0001', {}, { totalPence: 12000 });
    const r = await invite('landlord', { phone: '07700 900555' });
    const page = (await getViewerPage(db, tokenOf(r.link), NOW))!;
    expect(page.prices).toEqual([{ number: 'INV-0001', total: '£120.00', status: 'To pay' }]);
    expect(page.tenant).toContain('Jo Customer');
  });

  it('a landlord who is not the bill payer sees no prices, and loses them if the customer changes', async () => {
    await addDoc('invoice', 'INV-0001', {}, { totalPence: 12000 });
    const other = await invite('landlord', { phone: '07700 900999' });
    expect((await getViewerPage(db, tokenOf(other.link), NOW))!.prices).toEqual([]);
    const payer = await invite('landlord', { email: 'JO@example.com' });
    expect((await getViewerPage(db, tokenOf(payer.link), NOW))!.prices).toHaveLength(1);
  });

  it('bill payer change: prices stop on next load', async () => {
    await addDoc('invoice', 'INV-0001', {}, { totalPence: 12000 });
    const r = await invite('landlord', { phone: '07700 900555' });
    expect((await getViewerPage(db, tokenOf(r.link), NOW))!.prices).toHaveLength(1);
    await withTenant(db, eng.id, async (tx) => {
      await tx.update(customers).set({ phone: '+447700900888' });
      await tx.update(enquiries).set({ customerPhone: '+447700900888' });
    });
    expect((await getViewerPage(db, tokenOf(r.link), NOW))!.prices).toEqual([]);
  });

  it('homeowner has no tenant contact; draft certificates are not shown', async () => {
    await addDoc('gas_safety_record', 'GSR-0002', { status: 'draft' });
    const r = await invite('homeowner');
    const page = (await getViewerPage(db, tokenOf(r.link), NOW))!;
    expect(page.tenant).toBeNull();
    expect(page.documents).toEqual([]);
  });

  it('void certificate disappears', async () => {
    const d = await addDoc('gas_safety_record', 'GSR-0001');
    const r = await invite('agent');
    const token = tokenOf(r.link);
    expect((await getViewerPage(db, token, NOW))!.documents).toHaveLength(1);
    await withTenant(db, eng.id, (tx) => tx.update(documents).set({ status: 'void' }));
    expect((await getViewerPage(db, token, NOW))!.documents).toEqual([]);
    expect(await getViewerDocument(db, token, d.id, NOW)).toBeNull();
  });

  it('a viewer cannot fetch a document that is not on their page', async () => {
    const inv = await addDoc('invoice', 'INV-0001', {}, { totalPence: 100 });
    const r = await invite('landlord', { phone: '07700 900555' });
    expect(await getViewerDocument(db, tokenOf(r.link), inv.id, NOW)).toBeNull();
  });

  it('timeline follows a guest finishing their task', async () => {
    const { guest } = await inviteGuest(db, p, eng, job.id, { name: 'Bob Builder', trade: 'Builder', phone: '', note: '', photoKeys: [] }, NOW);
    const t = await addTask(db, eng, job.id, { title: 'Make good flue hole', guestId: guest.id });
    await setTaskDone(db, eng, t.id, true, NOW);
    expect((await listTasks(db, eng.id, job.id))[0].doneAt).not.toBeNull();
    const r = await invite('solicitor');
    const page = (await getViewerPage(db, tokenOf(r.link), NOW))!;
    expect(page.timeline.map((s) => s.label)).toEqual(['Job received', 'In progress', 'Builder done', 'Certificates issued', 'Complete']);
    expect(JSON.stringify(page)).not.toContain('flue hole');
  });

  it('photos Gary shared with a trade show for landlords but never solicitors, and only those files', async () => {
    const key = `${eng.id}/x/a.png`;
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ photoKeys: [key, `${eng.id}/x/b.png`] }));
    await inviteGuest(db, p, eng, job.id, { name: 'Bob', trade: 'Builder', phone: '', note: '', photoKeys: [key] }, NOW);
    const l = tokenOf((await invite('landlord')).link);
    const s = tokenOf((await invite('solicitor')).link);
    expect((await getViewerPage(db, l, NOW))!.photoKeys).toEqual([key]);
    expect(await viewerCanSeeFile(db, l, key, NOW)).toBe(true);
    expect(await viewerCanSeeFile(db, l, `${eng.id}/x/b.png`, NOW)).toBe(false);
    expect(await viewerCanSeeFile(db, s, key, NOW)).toBe(false);
  });
});

describe('link life', () => {
  it('removing a viewer kills the link; a wrong token gives nothing', async () => {
    const r = await invite('agent');
    await removeViewer(db, eng, r.viewer.id, NOW);
    expect(await getViewerPage(db, tokenOf(r.link), NOW)).toBeNull();
    expect(await getViewerPage(db, 'nope', NOW)).toBeNull();
  });

  it('link still works 11 months after complete, not 13', async () => {
    const r = await invite('agent');
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ status: 'done', updatedAt: new Date('2026-12-07T10:00:00Z') }));
    const token = tokenOf(r.link);
    expect(await getViewerPage(db, token, fixedClock('2027-11-07T10:00:00Z'))).not.toBeNull();
    expect(await getViewerPage(db, token, fixedClock('2028-01-10T10:00:00Z'))).toBeNull();
  });

  it('a booked date shows on the timeline', async () => {
    await withTenant(db, eng.id, (tx) => tx.insert(bookings).values({ engineerId: eng.id, enquiryId: job.id, bookedDate: '2026-12-09', slot: 'morning', startAt: new Date('2026-12-09T08:00:00Z'), endAt: new Date('2026-12-09T12:00:00Z') } as never));
    const r = await invite('agent');
    expect((await getViewerPage(db, tokenOf(r.link), NOW))!.timeline.map((s) => s.label)).toContain('Booked for Wed 9 Dec');
  });
});
