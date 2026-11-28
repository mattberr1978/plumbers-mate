import path from 'node:path';
import type { Db } from '@/db/client';
import { config } from '@/config';
import type { Providers } from './types';
import { fakeMessenger, fakeTelephony } from './fake/outbox';
import { diskFileStore } from './fake/files';
import { fakeTranscriber } from './fake/transcriber';
import { fakePostcodeLookup, fakeTravelTime } from './fake/geo';

export type { Providers } from './types';

export function createFakeProviders(db: Db): Providers {
  const files = diskFileStore(path.join(process.cwd(), config().DATA_DIR, 'files'));
  return {
    messenger: fakeMessenger(db),
    telephony: fakeTelephony(db),
    transcriber: fakeTranscriber(files),
    travel: fakeTravelTime(),
    postcodes: fakePostcodeLookup(),
    files,
  };
}

export function resolveProviders(db: Db, mode: string): Providers {
  if (mode === 'fake') return createFakeProviders(db);
  throw new Error(`PROVIDERS=${mode} is not supported yet (only "fake")`);
}

let override: Partial<Providers> | null = null;
export function setProvidersForTest(p: Partial<Providers> | null) {
  override = p;
}

export function getProviders(db: Db): Providers {
  const base = resolveProviders(db, config().PROVIDERS);
  return override ? { ...base, ...override } : base;
}
