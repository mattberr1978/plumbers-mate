import type { Photo } from './install';
import { PHOTO_KINDS } from '@/domain/boiler-photos';

export async function photosFromForm(form: FormData, field = 'photos'): Promise<Photo[]> {
  const files = form.getAll(field).filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f && f.size > 0);
  return Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) })));
}

/** The three labelled boiler photo boxes (photo_boiler, photo_badge, photo_pipework). */
export async function boilerPhotosFromForm(form: FormData): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const kind of PHOTO_KINDS) out.push(...(await photosFromForm(form, `photo_${kind}`)).map((ph) => ({ ...ph, kind })));
  return out;
}
