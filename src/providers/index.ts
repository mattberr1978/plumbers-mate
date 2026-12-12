import { withHardLimit } from './hard-limit';
import type { Db } from '@/db/client';
import { config, dataPath } from '@/config';
import type { Providers, Reader, SurveyReader } from './types';
import { fakeEmailer, fakeMessenger, fakeTelephony } from './fake/outbox';
import { diskFileStore } from './fake/files';
import { fakeTranscriber } from './fake/transcriber';
import { fakePostcodeLookup, fakeTravelTime } from './fake/geo';
import { fakeAddressFinder } from './fake/addresses';
import { fakeGeo } from './geo/fake';
import { geoTravelTime, liveGeo } from './geo/live';
import { rulesReader } from './reader/rules';
import { claudeReader } from './reader/claude';
import { pickSurveyReader } from './survey-reader';

export type { Providers } from './types';

export function createFakeProviders(db: Db): Providers {
  const files = diskFileStore(dataPath('files'));
  // SR3: GEO=live → real map points and road times; real travel times in the inbox too. Otherwise the demo's.
  const c = config();
  const live = c.GEO === 'live';
  const geo = live ? liveGeo({ orsKey: c.OPENROUTESERVICE_API_KEY, orsUrl: c.OPENROUTESERVICE_URL }) : fakeGeo();
  return {
    messenger: fakeMessenger(db),
    email: fakeEmailer(db),
    telephony: fakeTelephony(db),
    transcriber: fakeTranscriber(files),
    travel: live ? geoTravelTime(geo) : fakeTravelTime(),
    geo,
    postcodes: fakePostcodeLookup(),
    addresses: fakeAddressFinder(),
    files,
    reader: process.env.ANTHROPIC_API_KEY ? limitedReader(claudeReader({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', fallback: rulesReader() })) : rulesReader(),
    surveyReader: limitedSurveyReader(pickSurveyReader(process.env)),
  };
}

/** Phone webhooks must answer fast: the AI reader gets 6 seconds, then the rules read it. */
function limitedReader(inner: Reader): Reader {
  const rules = rulesReader();
  return { name: inner.name, read: (text, ctx) => withHardLimit(() => inner.read(text, ctx), 6000, () => rules.read(text, ctx), 'Enquiry reader') };
}

/** Survey reading can take a while (photos), but never more than 60 seconds; then Gary fills the review screen himself. */
function limitedSurveyReader(inner: SurveyReader): SurveyReader {
  return { name: inner.name, read: (input) => withHardLimit(() => inner.read(input), 60_000, async () => [], 'Survey reader') };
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
