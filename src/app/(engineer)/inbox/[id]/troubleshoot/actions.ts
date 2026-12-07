'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import type { Answer, NodeId, Outcome, StepId } from '@/domain/troubleshoot';
import { isFeatureOn } from '@/server/features';
import { answerStep, backStep, finishTroubleshoot, restartTroubleshoot, sendStepText, TroubleshootError } from '@/server/troubleshoot';
import { requireEngineer } from '@/server/session';

const path = (id: string) => `/inbox/${id}/troubleshoot`;

async function run(id: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    if (e instanceof TroubleshootError) redirect(`${path(id)}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(`/inbox/${id}`);
}

export async function answerAction(id: string, step: StepId, answer: Answer) {
  const eng = await requireEngineer();
  await run(id, async () => answerStep(await getDb(), eng, id, step, answer, systemClock));
  redirect(path(id));
}

export async function backAction(id: string) {
  const eng = await requireEngineer();
  await run(id, async () => backStep(await getDb(), eng, id));
  redirect(path(id));
}

export async function restartAction(id: string) {
  const eng = await requireEngineer();
  await run(id, async () => restartTroubleshoot(await getDb(), eng, id, systemClock));
  redirect(path(id));
}

export async function sendTextAction(id: string, node: NodeId, form: FormData) {
  const eng = await requireEngineer();
  let sent = false;
  await run(id, async () => {
    const db = await getDb();
    sent = await sendStepText(db, getProviders(db), eng, id, node, String(form.get('body') ?? ''));
  });
  redirect(`${path(id)}?sent=${sent ? node : 'no'}`);
}

/** Visit needed goes straight into booking (when Book it is on). */
export async function finishAction(id: string, kind: Outcome, form: FormData) {
  const eng = await requireEngineer();
  await run(id, async () => {
    const db = await getDb();
    await finishTroubleshoot(db, getProviders(db), eng, id, kind, String(form.get('note') ?? ''), systemClock);
  });
  revalidatePath('/inbox');
  redirect(kind === 'visit' && isFeatureOn(eng, 'bookIt') ? `/inbox/${id}/book` : path(id));
}
