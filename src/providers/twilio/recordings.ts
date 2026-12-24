import type { FileStore, Transcriber } from '../types';
import { TwilioError, sleep, type TwilioClient } from './client';

const KEY = /^recordings\/(RE[0-9a-f]{32})\.mp3$/i;

/**
 * Where a voicemail lives in our files. Built from the recording's id only: the RecordingUrl in the webhook is never
 * fetched, so no request can point the app at another address.
 */
export function recordingKeyFromSid(sid: string): string | null {
  return /^RE[0-9a-f]{32}$/i.test(sid) ? `recordings/${sid}.mp3` : null;
}

/**
 * Our own files, plus voicemails: one we don't have yet is fetched from Twilio (with the account's login), kept, and
 * served from our disk from then on. Deleting one (the retention job) deletes Twilio's copy too.
 */
export function twilioFileStore(inner: FileStore, client: TwilioClient): FileStore {
  return {
    put: inner.put,
    async get(key) {
      const have = await inner.get(key);
      const sid = KEY.exec(key)?.[1];
      if (have || !sid) return have;
      try {
        const data = await client.recording(sid);
        if (!data.length) return null;
        await inner.put(key, data, 'audio/mpeg');
        return { data, contentType: 'audio/mpeg' };
      } catch (e) {
        console.warn('Voicemail not fetched yet:', e instanceof TwilioError ? e.message : 'couldn’t save it');
        return null;
      }
    },
    async delete(key) {
      const sid = KEY.exec(key)?.[1];
      if (sid) {
        await client.deleteRecording(sid).catch((e) => {
          if (!(e instanceof TwilioError && e.status === 404)) console.error('Twilio’s copy of an old voicemail wasn’t deleted:', e instanceof TwilioError ? e.message : 'Error');
        });
      }
      await inner.delete(key);
    },
  };
}

/** Twilio can say a recording is ready a moment before it can be downloaded, so try a few times. */
export async function keepRecording(files: FileStore, key: string, waits = [1000, 3000], wait = sleep): Promise<boolean> {
  for (let i = 0; ; i++) {
    if (await files.get(key)) return true;
    if (i >= waits.length) return false;
    await wait(waits[i]);
  }
}

/**
 * Twilio writes the words down itself and posts them to /api/voice/transcription a minute or so later (US English only,
 * messages of 2 to 119 seconds). To swap in a better one, return the words from transcribe() and drop `later`.
 */
export function twilioTranscriber(): Transcriber {
  return { later: true, transcribe: async () => null };
}
