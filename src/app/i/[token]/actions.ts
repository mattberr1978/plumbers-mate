'use server';

import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { InstallError, NotFoundError, saveBoilerPhotos, saveInstallDetails, getInstallPage } from '@/server/install';
import { boilerPhotosFromForm, photosFromForm } from '@/server/form-files';
import { answersFromForm } from '@/components/install-fields';

export interface InstallState { ok: boolean; error?: string }

export async function submitInstall(token: string, _prev: InstallState, form: FormData): Promise<InstallState> {
  const db = await getDb();
  try {
    const p = getProviders(db);
    const page = await getInstallPage(db, token);
    if (page?.boilerPhotos) {
      // Labelled boiler / data badge / pipework photos; only new-boiler quotes also have questions.
      const photos = [...(await boilerPhotosFromForm(form)), ...(await photosFromForm(form))];
      if (page.photosOnly) await saveBoilerPhotos(db, p, token, photos);
      else await saveInstallDetails(db, p, token, answersFromForm(form), photos);
    } else {
      await saveInstallDetails(db, p, token, answersFromForm(form), await photosFromForm(form));
    }
    return { ok: true };
  } catch (e) {
    if (e instanceof InstallError || e instanceof NotFoundError) return { ok: false, error: e.message };
    throw e;
  }
}
