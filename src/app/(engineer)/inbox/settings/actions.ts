'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { saveHours, savePreset, setAway, setOverride } from '@/server/settings';
import type { PresetId } from '@/domain/availability';
import { requireEngineer } from '@/server/session';

export interface HoursState { ok: boolean; saved?: boolean; errors: Record<string, string> }

export async function saveHoursAction(_prev: HoursState, form: FormData): Promise<HoursState> {
  const eng = await requireEngineer();
  const input = {
    days: Array.from({ length: 7 }, (_, i) => ({
      on: form.get(`day${i}_on`) === 'on',
      from: String(form.get(`day${i}_from`) ?? ''),
      to: String(form.get(`day${i}_to`) ?? ''),
    })),
    ringThrough: form.get('ringThrough') === 'on',
    ringSeconds: form.get('ringSeconds'),
    digestTime: String(form.get('digestTime') ?? ''),
    urgentAlert: form.get('urgentAlert') === 'on',
    // Only present when the form showed the big job switch.
    bigJobAlert: form.has('bigJobShown') ? form.get('bigJobAlert') === 'on' : undefined,
    // Only present when the form showed the review link box.
    reviewLink: form.has('reviewShown') ? String(form.get('reviewLink') ?? '') : undefined,
  };
  const res = await saveHours(await getDb(), eng.id, input);
  revalidatePath('/inbox');
  return res.ok ? { ok: true, saved: true, errors: {} } : { ok: false, errors: res.errors };
}

export async function presetAction(id: PresetId) {
  const eng = await requireEngineer();
  await savePreset(await getDb(), eng.id, id);
  revalidatePath('/inbox');
  revalidatePath('/inbox/settings');
}

export async function overrideAction(mode: 'free' | 'busy' | 'normal') {
  if (!['free', 'busy', 'normal'].includes(mode)) return;
  const eng = await requireEngineer();
  await setOverride(await getDb(), eng.id, mode, systemClock);
  revalidatePath('/inbox');
}

export interface AwayState { ok: boolean; error?: string }

export async function awayAction(_prev: AwayState, form: FormData): Promise<AwayState> {
  const eng = await requireEngineer();
  const until = form.get('clear') ? null : String(form.get('until') ?? '');
  const res = await setAway(await getDb(), eng.id, until, systemClock);
  revalidatePath('/inbox');
  return { ok: res.ok, error: res.error };
}

export async function endAwayAction() {
  const eng = await requireEngineer();
  await setAway(await getDb(), eng.id, null, systemClock);
  revalidatePath('/inbox');
}
