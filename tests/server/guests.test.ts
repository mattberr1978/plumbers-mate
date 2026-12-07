import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, optOuts, simOutbox, type Engineer, type Enquiry } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import {
  GuestError, guestCanSeeFile, getGuestPage, inviteGuest, listGuests, listUpdates, postEngineerUpdate, postGuestUpdate, removeGuest,
} from '@/server/guests';
import { canAccessFile } from '@/server/inbox';
import { insertEngineer } from '../helpers';

const NOW = fixedClock('2026-12-07T10:00:00Z');
const PNG = (name = 'p.png') => ({ name, type: 'image/png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) });
let db: Db; let p: Providers; let eng: Engineer; let job: Enquiry; let n = 0;

async function makeJob(owner: Engineer, e: Partial<typeof enquiries.$inferInsert> = {}) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({
      engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: '+447700900555', customerName: 'Jo Customer',
      jobType: 'other', installToken: `g${n}-${Math.random()}`, address: 'Flat 2, 4 Elm Road, Lee, London', postcode: 'SE12 9XX',
      summary: 'Flue hole needs making good', photoKeys: [`${owner.id}/x/a.png`, `${owner.id}/x/b.png`], ...e,
    }).returning(),
  );
  return row;
}
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; from: string; body: string });
const bob = { name: 'Bob Builder', trade: 'Builder', phone: '07700 900961', note: 'Make good the flue hole', photoKeys: [] as string[] };
const tokenOf = (link: string) => link.split('/g/')[1];

beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { jobGuests: true } } });
  job = await makeJob(eng);
});

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.jobGuests).toMatchObject({ demo: true, live: false });
});

describe('inviting guests', () => {
  it('invites a guest, texts them the link from the business number', async () => {
    const r = await inviteGuest(db, p, eng, job.id, bob, NOW);
    expect(r.texted).toBe(true);
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0].to).toBe('+447700900961');
    expect(t[0].from).toBe(eng.businessNumber);
    expect(t[0].body).toMatch(/^Gary from Gary Gas has added you to a job at 4 Elm Road, SE12 9XX: http.*\/g\/[A-Za-z0-9_-]{20,}$/);
    expect(r.link).toBe(t[0].body.split(': ')[1]);
  });

  it('inviting the same mobile twice reuses the guest and re-sends', async () => {
    await inviteGuest(db, p, eng, job.id, bob, NOW);
    await inviteGuest(db, p, eng, job.id, { ...bob, phone: '+447700900961', note: 'Updated note' }, NOW);
    const guests = await listGuests(db, eng.id, job.id);
    expect(guests).toHaveLength(1);
    expect(guests[0].note).toBe('Updated note');
    expect(await texts()).toHaveLength(2);
  });

  it('opted-out number: saved, link returned, no text', async () => {
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900961' }));
    const r = await inviteGuest(db, p, eng, job.id, bob, NOW);
    expect(r.texted).toBe(false);
    expect(r.reason).toContain('asked not to get texts');
    expect(r.link).toMatch(/\/g\//);
    expect(await listGuests(db, eng.id, job.id)).toHaveLength(1);
    expect(await texts()).toHaveLength(0);
  });

  it('no mobile: saved, link returned, no text', async () => {
    const r = await inviteGuest(db, p, eng, job.id, { ...bob, phone: '' }, NOW);
    expect(r.texted).toBe(false);
    expect(r.reason).toMatch(/send the link yourself/);
    expect(await texts()).toHaveLength(0);
  });

  it('refuses a sixth guest', async () => {
    for (let i = 0; i < 5; i++) await inviteGuest(db, p, eng, job.id, { ...bob, name: `G${i}`, phone: `0770090097${i}` }, NOW);
    await expect(inviteGuest(db, p, eng, job.id, { ...bob, phone: '07700900979' }, NOW)).rejects.toBeInstanceOf(GuestError);
  });

  it('needs a name, and only shares the job’s own photos', async () => {
    await expect(inviteGuest(db, p, eng, job.id, { ...bob, name: ' ' }, NOW)).rejects.toBeInstanceOf(GuestError);
    await expect(inviteGuest(db, p, eng, job.id, { ...bob, photoKeys: ['someone/else.png'] }, NOW)).rejects.toBeInstanceOf(GuestError);
    const r = await inviteGuest(db, p, eng, job.id, { ...bob, photoKeys: [job.photoKeys[0]] }, NOW);
    expect(r.guest.photoKeys).toEqual([job.photoKeys[0]]);
  });

  it('another engineer cannot list or remove my guests', async () => {
    const { guest } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    const other = await insertEngineer(db, { settings: { features: { jobGuests: true } } });
    expect(await listGuests(db, other.id, job.id)).toEqual([]);
    await removeGuest(db, other, guest.id, NOW);
    expect(await listGuests(db, eng.id, job.id)).toHaveLength(1);
    await expect(inviteGuest(db, p, other, job.id, bob, NOW)).rejects.toBeInstanceOf(GuestError);
  });

  it('flag off: inviteGuest throws', async () => {
    const off = await insertEngineer(db, { settings: { features: { jobGuests: false } } });
    const offJob = await makeJob(off);
    await expect(inviteGuest(db, p, off, offJob.id, bob, NOW)).rejects.toThrow();
    expect(await texts()).toHaveLength(0);
  });
});

describe('the guest page', () => {
  it('guest page shows the job but never the customer phone', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, { ...bob, photoKeys: [job.photoKeys[1]] }, NOW);
    const page = await getGuestPage(db, tokenOf(link), NOW);
    expect(page).not.toBeNull();
    const json = JSON.stringify(page);
    expect(json).not.toContain('900555');
    expect(json).not.toContain('Jo Customer');
    expect(json).not.toContain('Flat 2');
    expect(page!.where).toBe('4 Elm Road, SE12 9XX');
    expect(page!.note).toBe('Make good the flue hole');
    expect(page!.defect).toBe('Flue hole needs making good');
    expect(page!.photoKeys).toEqual([job.photoKeys[1]]);
    expect(page!.businessName).toBe('Gary Gas');
    expect(page!.engineerSlug).toBe(eng.slug);
  });

  it('a wrong or malformed token gives nothing', async () => {
    expect(await getGuestPage(db, 'nope', NOW)).toBeNull();
    expect(await getGuestPage(db, 'a'.repeat(32), NOW)).toBeNull();
  });

  it('revoked link gives nothing', async () => {
    const { guest, link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    await removeGuest(db, eng, guest.id, NOW);
    expect(await getGuestPage(db, tokenOf(link), NOW)).toBeNull();
    expect(await listGuests(db, eng.id, job.id)).toHaveLength(0);
  });

  it('a link stops working 30 days after the job is done', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ status: 'done', updatedAt: new Date('2026-12-07T10:00:00Z') }));
    expect(await getGuestPage(db, tokenOf(link), NOW)).not.toBeNull();
    expect(await getGuestPage(db, tokenOf(link), fixedClock('2027-01-08T10:00:00Z'))).toBeNull();
  });

  it('flag switched off: the link gives nothing', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    const { engineers } = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    await db.update(engineers).set({ settings: { ...eng.settings, features: { jobGuests: false } } }).where(eq(engineers.id, eng.id));
    expect(await getGuestPage(db, tokenOf(link), NOW)).toBeNull();
  });

  it('guest A does not see guest B updates unless show all', async () => {
    const a = await inviteGuest(db, p, eng, job.id, bob, NOW);
    const b = await inviteGuest(db, p, eng, job.id, { ...bob, name: 'Sparky Sue', trade: 'Electrician', phone: '07700900962' }, NOW);
    await postGuestUpdate(db, p, tokenOf(b.link), { text: 'Cable run done', photos: [], done: false }, NOW);
    expect((await getGuestPage(db, tokenOf(a.link), NOW))!.updates.map((u) => u.text)).not.toContain('Cable run done');
    expect((await getGuestPage(db, tokenOf(b.link), NOW))!.updates.map((u) => u.text)).toContain('Cable run done');
    await inviteGuest(db, p, eng, job.id, { ...bob, showAll: true }, NOW);
    const seen = (await getGuestPage(db, tokenOf(a.link), NOW))!.updates;
    expect(seen.map((u) => u.text)).toContain('Cable run done');
    expect(seen.find((u) => u.text === 'Cable run done')!.who).toBe('Sparky Sue (Electrician)');
  });

  it('marking done texts Gary once', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    const before = (await texts()).length;
    await postGuestUpdate(db, p, tokenOf(link), { text: 'Done, filled and painted', photos: [PNG()], done: true }, NOW);
    await postGuestUpdate(db, p, tokenOf(link), { text: '', photos: [], done: true }, NOW);
    const t = (await texts()).slice(before);
    expect(t).toHaveLength(1);
    expect(t[0].to).toBe(eng.mobileNumber);
    expect(t[0].body).toMatch(/^Bob Builder \(Builder\) says their part is done at 4 Elm Road, SE12 9XX: http.*\/inbox\//);
    const page = (await getGuestPage(db, tokenOf(link), NOW))!;
    expect(page.done).toBe(true);
    expect(page.updates[0].photoKeys).toHaveLength(1);
    const ups = await listUpdates(db, eng.id, job.id);
    expect(ups[0].who).toBe('Bob Builder (Builder)');
    expect(await canAccessFile(db, eng.id, ups[0].photoKeys[0])).toBe(true);
  });

  it('refuses an empty update, non-photos and too many photos', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    await expect(postGuestUpdate(db, p, tokenOf(link), { text: '  ', photos: [], done: false }, NOW)).rejects.toBeInstanceOf(GuestError);
    await expect(postGuestUpdate(db, p, tokenOf(link), { text: 'x', photos: [{ name: 'a.svg', type: 'image/svg+xml', data: new Uint8Array([1]) }], done: false }, NOW)).rejects.toThrow(/isn't a photo/);
    await postGuestUpdate(db, p, tokenOf(link), { text: 'x', photos: [PNG(), PNG(), PNG(), PNG()], done: false }, NOW);
    await expect(postGuestUpdate(db, p, tokenOf(link), { text: 'y', photos: [PNG(), PNG(), PNG()], done: false }, NOW)).rejects.toThrow(/up to 6 photos/);
    await expect(postGuestUpdate(db, p, tokenOf(link), { text: 'z'.repeat(2001), photos: [], done: false }, NOW)).rejects.toBeInstanceOf(GuestError);
  });

  it('a revoked guest cannot post', async () => {
    const { guest, link } = await inviteGuest(db, p, eng, job.id, bob, NOW);
    await removeGuest(db, eng, guest.id, NOW);
    await expect(postGuestUpdate(db, p, tokenOf(link), { text: 'hello', photos: [], done: false }, NOW)).rejects.toBeInstanceOf(GuestError);
  });

  it('guest can only fetch files on their own page', async () => {
    const { link } = await inviteGuest(db, p, eng, job.id, { ...bob, photoKeys: [job.photoKeys[0]] }, NOW);
    const token = tokenOf(link);
    expect(await guestCanSeeFile(db, token, job.photoKeys[0], NOW)).toBe(true);
    expect(await guestCanSeeFile(db, token, job.photoKeys[1], NOW)).toBe(false);
    const otherJob = await makeJob(eng, { photoKeys: [`${eng.id}/y/c.png`] });
    expect(await guestCanSeeFile(db, token, otherJob.photoKeys[0], NOW)).toBe(false);
    expect(await guestCanSeeFile(db, 'bad', job.photoKeys[0], NOW)).toBe(false);
  });

  it('Gary\'s update shows on every guest page', async () => {
    const a = await inviteGuest(db, p, eng, job.id, bob, NOW);
    const b = await inviteGuest(db, p, eng, job.id, { ...bob, name: 'Sparky Sue', trade: 'Electrician', phone: '07700900962' }, NOW);
    await postEngineerUpdate(db, p, eng, job.id, { text: 'Gas capped, safe to work', photos: [PNG()] }, NOW);
    for (const g of [a, b]) {
      const u = (await getGuestPage(db, tokenOf(g.link), NOW))!.updates.find((x) => x.text === 'Gas capped, safe to work');
      expect(u?.who).toBe('Gary (Gary Gas)');
      expect(await guestCanSeeFile(db, tokenOf(g.link), u!.photoKeys[0], NOW)).toBe(true);
    }
  });
});
