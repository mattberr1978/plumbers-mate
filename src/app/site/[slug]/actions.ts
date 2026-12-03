'use server';

import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { submitWebEnquiry } from '@/server/webform';
import { engineerForSite } from '@/server/site-data';
import { boilerPhotosFromForm, photosFromForm } from '@/server/form-files';
import { answersFromForm } from '@/components/install-fields';

export interface EnquiryFormState { ok: boolean; errors: Record<string, string> }

export async function sendEnquiry(slug: string, _prev: EnquiryFormState, form: FormData): Promise<EnquiryFormState> {
  const eng = await engineerForSite(slug);
  if (!eng) return { ok: false, errors: { form: 'Sorry, something went wrong. Please call instead.' } };
  const db = await getDb();
  const jobType = String(form.get('jobType') ?? '');
  const res = await submitWebEnquiry(
    db,
    getProviders(db),
    eng,
    {
      name: String(form.get('name') ?? ''),
      phone: String(form.get('phone') ?? ''),
      postcode: String(form.get('postcode') ?? ''),
      jobType,
      message: String(form.get('message') ?? '') || undefined,
      install: jobType === 'install' ? answersFromForm(form) : undefined,
      photos: ['install', 'no_heat', 'service_cert'].includes(jobType) ? [...(await boilerPhotosFromForm(form)), ...(await photosFromForm(form))] : [],
      heardAbout: String(form.get('heardAbout') ?? '') || undefined,
      website: String(form.get('website') ?? ''),
    },
    systemClock,
  );
  return res.ok ? { ok: true, errors: {} } : { ok: false, errors: res.errors };
}
