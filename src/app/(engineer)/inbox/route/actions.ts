'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { photosFromForm } from '@/server/form-files';
import type { JobType } from '@/domain/route-day';
import { RouteDayError, copyRouteDay, createRouteDay, getStop, markStop } from '@/server/route-day';
import { dropMovedCopy } from '@/server/tally';
import { requireEngineer } from '@/server/session';
import { stopContext } from '@/server/day-jobs';
import { startContractRecord } from '@/server/certificates';

const MAX_FILE = 512 * 1024;

/** RD: a new route day from the pasted list and/or an uploaded CSV or text file. */
export async function createRouteDayAction(form: FormData) {
  const eng = await requireEngineer();
  const file = form.get('file');
  let text = String(form.get('list') ?? '');
  if (file && typeof file === 'object' && 'text' in file && file.size > 0) {
    if (file.size > MAX_FILE) redirect(`/inbox/route?error=${encodeURIComponent('That file is too big – a day’s list should be well under 0.5MB.')}`);
    text = `${text}\n${await file.text()}`;
  }
  let id: string;
  try {
    id = (await createRouteDay(await getDb(), eng, { text, startPostcode: String(form.get('start') ?? ''), day: String(form.get('day') ?? ''), title: String(form.get('title') ?? ''), contractId: String(form.get('contract') ?? '') || null, jobType: (String(form.get('jobType') ?? '') || null) as JobType | null }, systemClock)).id;
  } catch (e) {
    if (e instanceof RouteDayError) redirect(`/inbox/route?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/inbox/route/${id}`);
}

/**
 * LC: "Plan my day" from the checked list. The browser read the message, so only the addresses come here (never the
 * raw text). Returns a message instead of redirecting on a problem, so nothing the engineer pasted or fixed is lost.
 */
export async function planListAction(input: { stops: unknown; day: string; start: string; contract: string; jobType: string; title: string }): Promise<{ id: string } | { error: string }> {
  const eng = await requireEngineer();
  try {
    const d = await createRouteDay(await getDb(), eng, {
      stops: input?.stops ?? [], startPostcode: String(input?.start ?? ''), day: String(input?.day ?? ''), title: String(input?.title ?? ''),
      contractId: String(input?.contract ?? '') || null, jobType: (String(input?.jobType ?? '') || null) as JobType | null,
    }, systemClock);
    return { id: d.id };
  } catch (e) {
    if (e instanceof RouteDayError) return { error: e.message };
    throw e;
  }
}

/** Done / No access / Later / Back to do, from the run screen or the stop page. */
export async function markStopAction(stopId: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  const status = String(form.get('status') ?? '') as 'todo' | 'done' | 'no_access' | 'later';
  const stop = await getStop(db, eng, stopId);
  if (!stop) redirect('/inbox/route');
  const back = String(form.get('back') ?? '') === 'stop' ? `/inbox/route/${stop.dayId}/stop/${stopId}` : `/inbox/route/${stop.dayId}`;
  try {
    await markStop(db, getProviders(db), eng, stopId, {
      status, reason: form.get('reason') ? String(form.get('reason')) : null,
      note: form.has('note') ? String(form.get('note')) : undefined, photos: await photosFromForm(form),
    }, systemClock);
    if (status === 'done' || status === 'no_access') await dropMovedCopy(db, eng, stop);
  } catch (e) {
    if (e instanceof RouteDayError) redirect(`/inbox/route/${stop.dayId}/stop/${stopId}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(`/inbox/route/${stop.dayId}`);
  redirect(status === 'todo' ? back : `/inbox/route/${stop.dayId}?last=${stopId}`);
}

/** An old list, started again for today. */
export async function copyRouteDayAction(dayId: string) {
  const eng = await requireEngineer();
  let id: string;
  try { id = (await copyRouteDay(await getDb(), eng, dayId, systemClock)).id; } catch (e) {
    if (e instanceof RouteDayError) redirect(`/inbox/route?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/inbox/route/${id}`);
}

/** oneDay: open (or start) the gas safety or service record for a contract job – one tap, no double entry. */
export async function contractRecordAction(dayId: string, stopId: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  const s = await getStop(db, eng, stopId);
  const ctx = await stopContext(db, eng, dayId);
  if (!s || s.dayId !== dayId || !ctx) redirect('/inbox/jobs');
  const doc = await startContractRecord(db, eng, { stopId, address: s.address, postcode: s.postcode, ref: s.ref, contractName: ctx.tag, kind: s.jobType === 'service' ? 'service' : 'landlord' }, systemClock);
  redirect(`/inbox/certificates/${doc.id}`);
}
