import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { jobGuests, jobTasks, type Engineer, type JobTask } from '@/db/schema';
import { MAX_TASKS } from '@/domain/job-hub';
import type { Clock } from '@/domain/time';
import { getEnquiry } from './enquiries';
import { isFeatureOn } from './features';
import { GuestError } from './guests';

const UUID = /^[0-9a-f-]{36}$/i;

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'jobTasks')) throw new GuestError('Tasks on a job are switched off');
}

/** Gary adds a task for himself (guestId null) or for one of the trades on the job. */
export async function addTask(db: Db, eng: Engineer, enquiryId: string, input: { title: string; guestId: string | null }): Promise<JobTask> {
  mustBeOn(eng);
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new GuestError('Job not found');
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new GuestError('Please put what needs doing');
  return withTenant(db, eng.id, async (tx) => {
    if (input.guestId) {
      if (!UUID.test(input.guestId)) throw new GuestError('Pick one of the trades on this job');
      const [g] = await tx.select({ id: jobGuests.id }).from(jobGuests).where(and(eq(jobGuests.id, input.guestId), eq(jobGuests.enquiryId, e.id), isNull(jobGuests.revokedAt)));
      if (!g) throw new GuestError('Pick one of the trades on this job');
    }
    const existing = await tx.select({ id: jobTasks.id }).from(jobTasks).where(eq(jobTasks.enquiryId, e.id));
    if (existing.length >= MAX_TASKS) throw new GuestError(`A job can have up to ${MAX_TASKS} tasks`);
    return (await tx.insert(jobTasks).values({ engineerId: eng.id, enquiryId: e.id, title, guestId: input.guestId, position: existing.length }).returning())[0];
  });
}

/** Gary ticks (or un-ticks) any task on his job. */
export async function setTaskDone(db: Db, eng: Engineer, taskId: string, done: boolean, clock: Clock): Promise<void> {
  mustBeOn(eng);
  if (!UUID.test(taskId)) return;
  await withTenant(db, eng.id, (tx) => tx.update(jobTasks).set({ doneAt: done ? clock.now() : null }).where(eq(jobTasks.id, taskId)));
}

/** Gary deletes a task. */
export async function removeTask(db: Db, eng: Engineer, taskId: string): Promise<void> {
  if (!UUID.test(taskId)) return;
  await withTenant(db, eng.id, (tx) => tx.delete(jobTasks).where(eq(jobTasks.id, taskId)));
}

export async function listTasks(db: Db, engId: string, enquiryId: string): Promise<JobTask[]> {
  if (!UUID.test(enquiryId)) return [];
  return withTenant(db, engId, (tx) => tx.select().from(jobTasks).where(eq(jobTasks.enquiryId, enquiryId)).orderBy(asc(jobTasks.position), asc(jobTasks.createdAt)));
}
