'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { config } from '@/config';
import { getDb } from '@/db/client';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { setFeature } from '@/server/features';

/** Server actions can be POSTed from any page, so re-check the admin password here too. */
export async function toggleFeature(formData: FormData) {
  if (!isAdminAuthorized((await headers()).get('authorization'), config().ADMIN_PASSWORD)) throw new Error('Not authorised');
  const engId = String(formData.get('engineerId') ?? '');
  const key = String(formData.get('key') ?? '');
  const on = formData.get('on') === 'true';
  await setFeature(await getDb(), engId, key, on);
  revalidatePath('/admin/features');
}
