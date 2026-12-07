'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { config } from '@/config';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { markRewardGiven, setLeadStatus } from '@/server/referrals';

/** Server actions can be POSTed from any page, so re-check the admin password here too. */
async function mustBeAdmin() {
  if (!isAdminAuthorized((await headers()).get('authorization'), config().ADMIN_PASSWORD)) throw new Error('Not authorised');
}

export async function setLeadStatusAction(formData: FormData) {
  await mustBeAdmin();
  await setLeadStatus(await getDb(), String(formData.get('id') ?? ''), String(formData.get('status') ?? ''));
  revalidatePath('/admin/referrals');
}

export async function markRewardGivenAction(formData: FormData) {
  await mustBeAdmin();
  await markRewardGiven(await getDb(), String(formData.get('id') ?? ''), systemClock);
  revalidatePath('/admin/referrals');
}
