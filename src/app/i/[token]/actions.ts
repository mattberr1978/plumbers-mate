'use server';

import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { InstallError, NotFoundError, saveInstallDetails } from '@/server/install';
import { photosFromForm } from '@/server/form-files';
import { answersFromForm } from '@/components/install-fields';

export interface InstallState { ok: boolean; error?: string }

export async function submitInstall(token: string, _prev: InstallState, form: FormData): Promise<InstallState> {
  const db = await getDb();
  try {
    await saveInstallDetails(db, getProviders(db), token, answersFromForm(form), await photosFromForm(form));
    return { ok: true };
  } catch (e) {
    if (e instanceof InstallError || e instanceof NotFoundError) return { ok: false, error: e.message };
    throw e;
  }
}
