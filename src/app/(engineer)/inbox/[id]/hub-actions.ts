'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { requireEngineer } from '@/server/session';
import { layoutOn } from '@/components/inbox/tabs';
import type { Engineer } from '@/db/schema';
import { GuestError } from '@/server/guests';
import { addTask, removeTask, setTaskDone } from '@/server/job-tasks';
import { inviteViewer, removeViewer } from '@/server/job-viewers';

/** Back to where the card is: the job page, or (N2 layout) its People on this job page. */
const back = (id: string, q: string, eng: Engineer) => `/inbox/${id}${layoutOn(eng) ? '/people' : ''}?${q}#hub`;

async function run(eng: Engineer, enquiryId: string, fn: () => Promise<string>) {
  let q: string;
  try {
    q = await fn();
  } catch (e) {
    if (!(e instanceof GuestError)) throw e;
    q = `hubError=${encodeURIComponent(e.message)}`;
  }
  revalidatePath(`/inbox/${enquiryId}`);
  redirect(back(enquiryId, q, eng));
}

/** L4: add a task for Gary or one of the trades. */
export async function addTaskAction(enquiryId: string, form: FormData) {
  const eng = await requireEngineer();
  const who = String(form.get('who') ?? '');
  await run(eng, enquiryId, async () => {
    await addTask(await getDb(), eng, enquiryId, { title: String(form.get('title') ?? ''), guestId: who && who !== 'me' ? who : null });
    return 'hub=task';
  });
}

export async function tickTaskAction(enquiryId: string, taskId: string, done: boolean) {
  const eng = await requireEngineer();
  await run(eng, enquiryId, async () => { await setTaskDone(await getDb(), eng, taskId, done, systemClock); return 'hub=ticked'; });
}

export async function removeTaskAction(enquiryId: string, taskId: string) {
  const eng = await requireEngineer();
  await run(eng, enquiryId, async () => { await removeTask(await getDb(), eng, taskId); return 'hub=task-removed'; });
}

/** L4: share a read-only progress link with a landlord, agent, council, homeowner, solicitor or estate agent. */
export async function inviteViewerAction(enquiryId: string, form: FormData) {
  const eng = await requireEngineer();
  await run(eng, enquiryId, async () => {
    const db = await getDb();
    const r = await inviteViewer(db, getProviders(db), eng, enquiryId, {
      role: String(form.get('role') ?? ''),
      name: String(form.get('name') ?? ''),
      phone: String(form.get('phone') ?? ''),
      email: String(form.get('email') ?? ''),
    }, systemClock);
    return r.texted ? `hub=texted&who=${encodeURIComponent(r.viewer.name)}` : `hub=notexted&why=${encodeURIComponent(r.reason ?? '')}`;
  });
}

export async function removeViewerAction(enquiryId: string, viewerId: string) {
  const eng = await requireEngineer();
  await run(eng, enquiryId, async () => { await removeViewer(await getDb(), eng, viewerId, systemClock); return 'hub=viewer-removed'; });
}
