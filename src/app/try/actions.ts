'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { pickReferrer } from '@/domain/referrals';
import { captureLead, referrerFor } from '@/server/referrals';

const REF_COOKIE = 'pm_ref';

export async function tryPlumbersMateAction(formData: FormData) {
  const get = (k: string) => String(formData.get(k) ?? '');
  const db = await getDb();
  // First referrer wins: the cookie, else the link on the form itself (private browsing has no cookie).
  const ref = pickReferrer((await cookies()).get(REF_COOKIE)?.value ?? null, get('ref') || null);
  const referrer = await referrerFor(db, ref);
  const result = await captureLead(db, getProviders(db), {
    name: get('name'), phone: get('phone'), trade: get('trade'), postcode: get('postcode'),
    ref: referrer ? ref : null, source: get('src'), website: get('website'),
  }, systemClock);
  if (!result.ok) {
    const first = Object.values(result.errors)[0];
    redirect(`/?${referrer ? `ref=${referrer.slug}&` : ''}error=${encodeURIComponent(first)}#try`);
  }
  redirect('/?thanks=1#try');
}
