'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { saveRounds } from '@/server/rounds';
import { requireEngineer } from '@/server/session';

/** "Your days": visits a day, start time and London traffic. */
export async function saveRoundsAction(form: FormData) {
  const eng = await requireEngineer();
  const traffic = form.get('traffic');
  const res = await saveRounds(await getDb(), eng, {
    perDay: Number(form.get('perDay')), start: String(form.get('start') ?? ''),
    ...(traffic !== null ? { trafficFactor: Number(traffic) } : {}),
  });
  redirect(res.ok ? '/inbox/settings/rounds?saved=1' : `/inbox/settings/rounds?error=${encodeURIComponent(res.errors[0])}`);
}
