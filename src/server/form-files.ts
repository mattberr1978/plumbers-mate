import type { Photo } from './install';

export async function photosFromForm(form: FormData, field = 'photos'): Promise<Photo[]> {
  const files = form.getAll(field).filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f && f.size > 0);
  return Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) })));
}
