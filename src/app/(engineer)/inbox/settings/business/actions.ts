'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { isLogoImage } from '@/lib/pdf/engine';
import { getBusinessDetails, saveBusinessDetails } from '@/server/business';
import { requireEngineer } from '@/server/session';

export interface BusinessState { ok: boolean; saved?: boolean; errors: Record<string, string> }

export async function saveBusinessAction(_prev: BusinessState, form: FormData): Promise<BusinessState> {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) return { ok: false, errors: { tradingName: 'This is switched off' } };
  const input = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
  const db = await getDb();
  // Logo: keep the saved one unless Gary picks a new file or ticks “remove”.
  let logo = (await getBusinessDetails(db, eng.id))?.logo ?? '';
  if (form.get('removeLogo') === 'on') logo = '';
  const file = form.get('logoFile');
  if (file instanceof File && file.size > 0) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isLogoImage(bytes)) return { ok: false, errors: { logoFile: 'Use a PNG or JPG picture under 1 MB' } };
    logo = Buffer.from(bytes).toString('base64');
  }
  const res = await saveBusinessDetails(db, eng.id, { ...input, logo, vatRegistered: form.get('vatRegistered') === 'on' });
  revalidatePath('/inbox/settings/business');
  return res.ok ? { ok: true, saved: true, errors: {} } : { ok: false, errors: res.errors };
}
