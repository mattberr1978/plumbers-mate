'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { isPriority, parseMaterial, type Material, type ReadSurvey } from '@/domain/survey';
import { getProviders } from '@/providers';
import { photosFromForm } from '@/server/form-files';
import { requireEngineer } from '@/server/session';
import { DuplicateOrderError, addSurvey, createJobFromSurvey, dismissSurvey, setMaterialGot } from '@/server/surveys';

const s = (form: FormData, k: string) => { const v = form.get(k); return typeof v === 'string' ? v.trim() : ''; };

/** L3: Gary adds a works order (paste, PDF or photos). Read, then straight to the review screen. */
export async function addSurveyAction(form: FormData) {
  const eng = await requireEngineer();
  const f = form.get('pdf');
  const pdf = f && typeof f === 'object' && 'arrayBuffer' in f && f.size > 0 ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null;
  let id: string;
  try {
    const db = await getDb();
    const survey = await addSurvey(db, getProviders(db), eng, { text: s(form, 'text'), pdf, photos: await photosFromForm(form, 'photos') }, systemClock);
    id = survey.id;
  } catch (e) {
    return redirect(`/inbox/surveys?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath('/inbox/surveys');
  redirect(`/inbox/surveys/${id}`);
}

/** The review card's boxes, back into a works order. Materials and works are one per line. */
function editedFrom(form: FormData): ReadSurvey {
  const lines = (k: string) => s(form, k).split('\n').map((l) => l.trim()).filter(Boolean);
  const priority = s(form, 'priority');
  return {
    client: s(form, 'client'),
    orderRef: s(form, 'orderRef') || null,
    address: s(form, 'address'),
    postcode: s(form, 'postcode') || null,
    tenantName: s(form, 'tenantName') || null,
    tenantPhone: s(form, 'tenantPhone') || null,
    targetDate: s(form, 'targetDate') || null,
    priority: isPriority(priority) ? priority : null,
    works: lines('works'),
    materials: lines('materials').map(parseMaterial).filter((m): m is Material => !!m),
  };
}

/** **Create job** on one order of a survey. An order number already used sends him back with the warning. */
export async function createJobAction(surveyId: string, index: number, form: FormData) {
  const eng = await requireEngineer();
  let enquiryId: string;
  try {
    const db = await getDb();
    ({ enquiryId } = await createJobFromSurvey(db, getProviders(db), eng, surveyId, index, editedFrom(form), { allowDuplicate: form.get('allowDuplicate') === 'yes' }, systemClock));
  } catch (e) {
    const p = new URLSearchParams({ error: (e as Error).message, order: String(index) });
    if (e instanceof DuplicateOrderError) p.set('dup', e.enquiryId);
    return redirect(`/inbox/surveys/${surveyId}?${p}#order-${index}`);
  }
  revalidatePath('/inbox');
  revalidatePath('/inbox/surveys');
  revalidatePath('/inbox/paperwork');
  redirect(`/inbox/${enquiryId}`);
}

export async function dismissSurveyAction(surveyId: string) {
  const eng = await requireEngineer();
  await dismissSurvey(await getDb(), eng, surveyId);
  revalidatePath('/inbox/surveys');
  revalidatePath('/inbox/paperwork');
  redirect('/inbox/surveys');
}

/** Tick a material off on the job (or untick it). */
export async function materialGotAction(enquiryId: string, index: number, got: boolean) {
  const eng = await requireEngineer();
  await setMaterialGot(await getDb(), eng, enquiryId, index, got).catch(() => undefined);
  revalidatePath(`/inbox/${enquiryId}`);
}
