'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { saveBusinessDetails } from '@/server/business';
import { requireEngineer } from '@/server/session';

export interface BusinessState { ok: boolean; saved?: boolean; errors: Record<string, string> }

export async function saveBusinessAction(_prev: BusinessState, form: FormData): Promise<BusinessState> {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) return { ok: false, errors: { tradingName: 'This is switched off' } };
  const input = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
  const res = await saveBusinessDetails(await getDb(), eng.id, { ...input, vatRegistered: form.get('vatRegistered') === 'on' });
  revalidatePath('/inbox/settings/business');
  return res.ok ? { ok: true, saved: true, errors: {} } : { ok: false, errors: res.errors };
}
