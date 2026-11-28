import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { FileStore } from '../types';

/** Stores files on local disk under DATA_DIR/files, with a sidecar for the content type. */
export function diskFileStore(root: string): FileStore {
  const safe = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(path.resolve(root) + path.sep)) throw new Error('Invalid file key');
    return p;
  };
  return {
    async put(key, data, contentType) {
      const p = safe(key);
      await mkdir(path.dirname(p), { recursive: true });
      await writeFile(p, data);
      await writeFile(`${p}.type`, contentType);
    },
    async get(key) {
      const p = safe(key);
      try {
        const [data, type] = await Promise.all([readFile(p), readFile(`${p}.type`, 'utf8')]);
        return { data: new Uint8Array(data), contentType: type };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const p = safe(key);
      await rm(p, { force: true });
      await rm(`${p}.type`, { force: true });
    },
  };
}
