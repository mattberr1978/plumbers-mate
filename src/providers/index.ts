import type { Db } from '@/db/client';
import { config, dataPath } from '@/config';
import type { Providers } from './types';
import { fakeEmailer, fakeMessenger, fakeTelephony } from './fake/outbox';
import { diskFileStore } from './fake/files';
import { fakeTranscriber } from './fake/transcriber';
import { fakePostcodeLookup, fakeTravelTime } from './fake/geo';
import { fakeAddressFinder } from './fake/addresses';
import { rulesReader } from './reader/rules';
import { claudeReader } from './reader/claude';
import { pickSurveyReader } from './survey-reader';
import { createAdvisor } from './advisor';

export type { Providers } from './types';

export function createFakeProviders(db: Db): Providers {
  const files = diskFileStore(dataPath('files'));
  return {
    messenger: fakeMessenger(db),
    email: fakeEmailer(db),
    telephony: fakeTelephony(db),
    transcriber: fakeTranscriber(files),
    travel: fakeTravelTime(),
    postcodes: fakePostcodeLookup(),
    addresses: fakeAddressFinder(),
    files,
    reader: process.env.ANTHROPIC_API_KEY
      ? claudeReader({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', fallback: rulesReader() })
      : rulesReader(),
    surveyReader: pickSurveyReader(process.env),
    advisor: createAdvisor(),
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
