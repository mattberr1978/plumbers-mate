import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { dataPath } from '@/config';

describe('dataPath', () => {
  it('uses an absolute DATA_DIR as-is (e.g. a mounted disk)', () => {
    expect(dataPath('pg', '/var/data')).toBe('/var/data/pg');
  });
  it('resolves a relative DATA_DIR against the app folder', () => {
    expect(dataPath('files', '.data')).toBe(path.join(process.cwd(), '.data', 'files'));
  });
});
