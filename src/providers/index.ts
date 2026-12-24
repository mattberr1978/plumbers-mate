import { withHardLimit } from './hard-limit';
import type { Db } from '@/db/client';
import { config, dataPath, missingLiveSettings } from '@/config';
import type { Providers, Reader, SurveyReader } from './types';
import { fakeEmailer, fakeMessenger, fakeTelephony } from './fake/outbox';
import { diskFileStore } from './fake/files';
import { fakeTranscriber } from './fake/transcriber';
import { fakePostcodeLookup, fakeTravelTime } from './fake/geo';
import { fakeAddressFinder } from './fake/addresses';
import { fakeGeo } from './geo/fake';
import { geoTravelTime, liveGeo } from './geo/live';
import { postcodesIoLookup } from './live/postcodes';
import { noAddressFinder, noEmail } from './live/unavailable';
import { twilioClient } from './twilio/client';
import { guardedMessenger } from './twilio/guard';
import { twilioMessenger, twilioTelephony } from './twilio/messenger';
import { twilioFileStore, twilioTranscriber } from './twilio/recordings';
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
    reader: pickReader(),
    surveyReader: limitedSurveyReader(pickSurveyReader(process.env)),
  };
}

/**
 * T1: the live copy. Real texts, calls, voicemails, postcodes and map points; travel is an estimate from the distance.
 * Email and the address finder aren't set up, and say so instead of pretending (./live/unavailable.ts).
 */
export function createTwilioProviders(db: Db, http: { fetch?: typeof fetch; now?: () => Date } = {}): Providers {
  const c = config();
  const missing = missingLiveSettings(c);
  if (missing.length) throw new Error(`Real phones need these settings: ${missing.join(', ')}`);
  const client = twilioClient({ accountSid: c.TWILIO_ACCOUNT_SID!, authToken: c.TWILIO_AUTH_TOKEN!, fetch: http.fetch });
  const geo = liveGeo({ orsKey: c.OPENROUTESERVICE_API_KEY, orsUrl: c.OPENROUTESERVICE_URL, fetch: http.fetch });
  return {
    messenger: guardedMessenger(db, twilioMessenger(client), { alertTo: c.OWNER_ALERT_NUMBER!, alertFrom: c.TWILIO_NUMBER!, now: http.now }),
    email: noEmail,
    telephony: twilioTelephony(client, c.APP_URL),
    transcriber: twilioTranscriber(),
    travel: geoTravelTime(geo),
    geo,
    postcodes: postcodesIoLookup({ fetch: http.fetch }),
    addresses: noAddressFinder,
    files: twilioFileStore(diskFileStore(dataPath('files')), client),
    reader: pickReader(),
    surveyReader: limitedSurveyReader(pickSurveyReader(process.env)),
  };
}

function pickReader(): Reader {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return rulesReader();
  return limitedReader(claudeReader({ apiKey: key, model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', fallback: rulesReader() }));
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
  if (mode === 'twilio') return createTwilioProviders(db);
  throw new Error(`PROVIDERS=${mode} is not supported (use "fake" or "twilio")`);
}

let override: Partial<Providers> | null = null;
export function setProvidersForTest(p: Partial<Providers> | null) {
  override = p;
}

export function getProviders(db: Db): Providers {
  const base = resolveProviders(db, config().PROVIDERS);
  return override ? { ...base, ...override } : base;
}
