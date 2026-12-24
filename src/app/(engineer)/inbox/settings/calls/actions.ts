'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { mergeSettings } from '@/server/settings';
import { requireEngineer } from '@/server/session';

export async function divertAction(on: boolean) {
  const eng = await requireEngineer();
  await mergeSettings(await getDb(), eng.id, { divertCalls: on === true });
  revalidatePath('/inbox', 'layout');
}
