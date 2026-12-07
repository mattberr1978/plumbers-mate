'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import type { FactId, SafetyId, TestResult, YesNo } from '@/domain/kt';
import { systemClock } from '@/domain/time';
import { startRecord } from '@/server/certificates';
import { startNotice } from '@/server/notices';
import {
  FaultFinderError, answerFact, answerSafety, backFaultFind, confirmFix, enoughFacts, linkDocument, noticePrefill, recordPrefill,
  recordTest, sendFoundText, setChanges, startFaultFind, stateProblem,
} from '@/server/fault-finder';
import { requireEngineer } from '@/server/session';

const path = (id: string) => `/inbox/fault-finder/${id}`;
const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string) : '');

async function run(id: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    if (e instanceof FaultFinderError) redirect(`${path(id)}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
}

/** From a job (enquiry) or on its own (Paperwork). Carries on with an open one for the same job. */
export async function startFaultFindAction(enquiryId: string | null) {
  const eng = await requireEngineer();
  let id = '';
  try {
    id = (await startFaultFind(await getDb(), eng, { enquiryId }, systemClock)).id;
  } catch (e) {
    if (e instanceof FaultFinderError) redirect(enquiryId ? `/inbox/${enquiryId}` : '/inbox/paperwork');
    throw e;
  }
  redirect(path(id));
}

export async function safetyAction(id: string, q: SafetyId, a: YesNo) {
  const eng = await requireEngineer();
  await run(id, async () => answerSafety(await getDb(), eng, id, q, a));
  redirect(path(id));
}

export async function problemAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  await run(id, async () => { const db = await getDb(); await stateProblem(db, getProviders(db), eng, id, str(form, 'statement'), str(form, 'makeModel')); });
  redirect(path(id));
}

export async function factAction(id: string, fact: FactId, value: string) {
  const eng = await requireEngineer();
  await run(id, async () => answerFact(await getDb(), eng, id, fact, value));
  redirect(path(id));
}

export async function enoughAction(id: string) {
  const eng = await requireEngineer();
  await run(id, async () => enoughFacts(await getDb(), eng, id));
  redirect(path(id));
}

export async function changesAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  await run(id, async () => { const db = await getDb(); await setChanges(db, getProviders(db), eng, id, form.getAll('change').map(String)); });
  redirect(path(id));
}

export async function testAction(id: string, causeId: string, result: TestResult | 'undo') {
  const eng = await requireEngineer();
  await run(id, async () => recordTest(await getDb(), eng, id, causeId, result));
  redirect(`${path(id)}#causes`);
}

export async function fixAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  await run(id, async () => confirmFix(await getDb(), eng, id, str(form, 'cause'), str(form, 'fixed'), str(form, 'parts'), systemClock, str(form, 'own')));
  revalidatePath('/inbox');
  redirect(path(id));
}

export async function backAction(id: string) {
  const eng = await requireEngineer();
  await run(id, async () => backFaultFind(await getDb(), eng, id));
  redirect(path(id));
}

export async function textAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  let sent = false;
  await run(id, async () => { const db = await getDb(); sent = await sendFoundText(db, getProviders(db), eng, id, str(form, 'body'), systemClock); });
  redirect(`${path(id)}?sent=${sent ? 'yes' : 'no'}`);
}

/** Unsafe: straight to a warning notice filled in with what was found. */
export async function noticeAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  let docId = '';
  await run(id, async () => {
    const pre = await noticePrefill(db, eng, id);
    if (pre.find.state.noticeId) { docId = pre.find.state.noticeId; return; }
    docId = (await startNotice(db, eng, { prefill: pre.prefill, phone: pre.phone }, systemClock)).id;
    await linkDocument(db, eng, id, 'noticeId', docId);
  });
  redirect(`/inbox/certificates/notice/${docId}`);
}

/** A service record with the appliance, defects and remedial work filled in. */
export async function recordAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  let docId = '';
  await run(id, async () => {
    const pre = await recordPrefill(db, eng, id);
    if (pre.find.state.recordId) { docId = pre.find.state.recordId; return; }
    docId = (await startRecord(db, eng, { customerId: pre.customerId, propertyId: pre.propertyId, kind: 'service', appliance: pre.appliance }, systemClock)).id;
    await linkDocument(db, eng, id, 'recordId', docId);
  });
  redirect(`/inbox/certificates/${docId}`);
}
