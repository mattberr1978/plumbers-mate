'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { isLogoImage } from '@/lib/pdf/engine';
import { businessSection, getSavedBusiness, saveBusinessSection, type BusinessSection } from '@/server/business';
import { requireEngineer } from '@/server/session';

export interface BusinessState { ok: boolean; saved?: boolean; errors: Record<string, string> }

/** UX3: save one section of Business details, then back to the checklist with "Saved ✓". */
export async function saveBusinessSectionAction(key: BusinessSection, _prev: BusinessState, form: FormData): Promise<BusinessState> {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork') || !businessSection(key)) return { ok: false, errors: { form: 'This is switched off' } };
  const input: Record<string, unknown> = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
  const db = await getDb();
  const saved = await getSavedBusiness(db, eng.id);
  if (key === 'logo') {
    // Keep the saved logo unless Gary picks a new file or ticks “remove”.
    let logo = saved?.logo ?? '';
    if (form.get('removeLogo') === 'on') logo = '';
    const file = form.get('logoFile');
    if (file instanceof File && file.size > 0) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isLogoImage(bytes)) return { ok: false, errors: { logoFile: 'Use a PNG or JPG picture under 1 MB' } };
      logo = Buffer.from(bytes).toString('base64');
    }
    input.logo = logo;
  }
  if (key === 'getting-paid') {
    input.vatRegistered = form.get('vatRegistered') === 'on';
    // X1: the accountant's email box only shows with "Send to my accountant" on; without it, keep what's saved.
    if (!form.has('accountantEmail')) input.accountantEmail = saved?.accountantEmail ?? '';
  }
  const res = await saveBusinessSection(db, eng, key, input);
  if (!res.ok) return { ok: false, errors: res.errors };
  revalidatePath('/inbox/settings/business');
  redirect(`/inbox/settings/business?saved=${key}`);
}
