import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer, type Enquiry } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { GuestError, getGuestPage, guestSetTaskDone, inviteGuest, removeGuest } from '@/server/guests';
import { addTask, listTasks, setTaskDone } from '@/server/job-tasks';
import { insertEngineer } from '../helpers';

const NOW = fixedClock('2026-12-07T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let job: Enquiry; let n = 0;

async function makeJob(owner: Engineer) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: '+447700900555', customerName: 'Jo Customer', jobType: 'other', installToken: `t${n}-${Math.random()}`, address: '4 Elm Road, Lee', postcode: 'SE12 9XX' }).returning(),
  );
  return row;
}
const invite = (name: string, phone: string) => inviteGuest(db, p, eng, job.id, { name, trade: 'Builder', phone, note: '', photoKeys: [] }, NOW);
const tokenOf = (link: string) => link.split('/g/')[1];

beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { jobGuests: true, jobTasks: true } } });
  job = await makeJob(eng);
});

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.jobTasks).toMatchObject({ demo: true, live: false });
  expect(FEATURES.jobViewers).toMatchObject({ demo: true, live: false });
});

describe('tasks on a job', () => {
  it('Gary adds tasks for himself and a guest', async () => {
    const { guest } = await invite('Bob Builder', '07700 900961');
    await addTask(db, eng, job.id, { title: 'Cap gas', guestId: null });
    await addTask(db, eng, job.id, { title: 'Make good flue hole', guestId: guest.id });
    const tasks = await listTasks(db, eng.id, job.id);
    expect(tasks.map((t) => [t.title, t.guestId])).toEqual([['Cap gas', null], ['Make good flue hole', guest.id]]);
  });

  it('a guest can tick only their own task', async () => {
    const { guest, link } = await invite('Bob Builder', '07700 900961');
    const other = await invite('Sparky Sam', '07700 900962');
    await addTask(db, eng, job.id, { title: 'Cap gas', guestId: null });
    await addTask(db, eng, job.id, { title: 'Make good', guestId: guest.id });
    await addTask(db, eng, job.id, { title: 'Rewire', guestId: other.guest.id });
    const [gary, mine, theirs] = await listTasks(db, eng.id, job.id);
    const token = tokenOf(link);
    expect((await getGuestPage(db, token, NOW))!.tasks).toEqual([{ id: mine.id, title: 'Make good', done: false }]);
    expect(await guestSetTaskDone(db, token, gary.id, true, NOW)).toBe(false);
    expect(await guestSetTaskDone(db, token, theirs.id, true, NOW)).toBe(false);
    expect(await guestSetTaskDone(db, token, mine.id, true, NOW)).toBe(true);
    const after = await listTasks(db, eng.id, job.id);
    expect(after.map((t) => !!t.doneAt)).toEqual([false, true, false]);
    expect((await getGuestPage(db, token, NOW))!.tasks[0].done).toBe(true);
  });

  it('Gary can tick a task himself', async () => {
    const t = await addTask(db, eng, job.id, { title: 'Cap gas', guestId: null });
    await setTaskDone(db, eng, t.id, true, NOW);
    expect((await listTasks(db, eng.id, job.id))[0].doneAt).toEqual(NOW.now());
    await setTaskDone(db, eng, t.id, false, NOW);
    expect((await listTasks(db, eng.id, job.id))[0].doneAt).toBeNull();
  });

  it('removing a guest unassigns their open tasks', async () => {
    const { guest } = await invite('Bob Builder', '07700 900961');
    const open = await addTask(db, eng, job.id, { title: 'Make good', guestId: guest.id });
    const finished = await addTask(db, eng, job.id, { title: 'Dig', guestId: guest.id });
    await setTaskDone(db, eng, finished.id, true, NOW);
    await removeGuest(db, eng, guest.id, NOW);
    const tasks = await listTasks(db, eng.id, job.id);
    const o = tasks.find((t) => t.id === open.id)!;
    expect(o.guestId).toBeNull();
    expect(o.unassignedFrom).toBe('Bob Builder');
    expect(tasks.find((t) => t.id === finished.id)!.guestId).toBe(guest.id);
  });

  it('21st task refused', async () => {
    for (let i = 0; i < 20; i++) await addTask(db, eng, job.id, { title: `Task ${i}`, guestId: null });
    await expect(addTask(db, eng, job.id, { title: 'One too many', guestId: null })).rejects.toThrow(GuestError);
  });

  it('refuses a guest from another job, and an empty title', async () => {
    const other = await makeJob(eng);
    const { guest } = await inviteGuest(db, p, eng, other.id, { name: 'Bob', trade: 'Builder', phone: '', note: '', photoKeys: [] }, NOW);
    await expect(addTask(db, eng, job.id, { title: 'x', guestId: guest.id })).rejects.toThrow(GuestError);
    await expect(addTask(db, eng, job.id, { title: '  ', guestId: null })).rejects.toThrow(GuestError);
  });

  it('with the flag off: no tasks can be added and guests see none', async () => {
    const off = await insertEngineer(db, { settings: { features: { jobGuests: true, jobTasks: false } } });
    const j = await makeJob(off);
    await expect(addTask(db, off, j.id, { title: 'Cap gas', guestId: null })).rejects.toThrow(GuestError);
    const { link } = await inviteGuest(db, p, off, j.id, { name: 'Bob', trade: 'Builder', phone: '', note: '', photoKeys: [] }, NOW);
    expect((await getGuestPage(db, tokenOf(link), NOW))!.tasks).toEqual([]);
  });

  it('another engineer cannot add tasks to my job', async () => {
    const other = await insertEngineer(db, { settings: { features: { jobGuests: true, jobTasks: true } } });
    await expect(addTask(db, other, job.id, { title: 'x', guestId: null })).rejects.toThrow(GuestError);
  });
});
