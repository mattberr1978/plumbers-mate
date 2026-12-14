'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { saveRounds } from '@/server/rounds';
import { requireEngineer } from '@/server/session';

/** SR1: the "Your service days" form. One row per area: `area` = outcode, `day_<OUTCODE>` = ticked weekdays. */
export async function saveRoundsAction(form: FormData) {
  const eng = await requireEngineer();
  const extra = String(form.get('newArea') ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const outcodes = form.getAll('area').map(String);
  const areas = outcodes.map((outcode) => ({ outcode, days: form.getAll(`day_${outcode}`).map(Number) }));
  if (extra) areas.push({ outcode: extra, days: form.getAll('day_new').map(Number) });
  const traffic = form.get('traffic');
  const res = await saveRounds(await getDb(), eng, {
    areas, perDay: Number(form.get('perDay')), start: String(form.get('start') ?? ''),
    ...(traffic !== null ? { trafficFactor: Number(traffic) } : {}),
  });
  redirect(res.ok ? '/inbox/settings/rounds?saved=1' : `/inbox/settings/rounds?error=${encodeURIComponent(res.errors[0])}`);
}
