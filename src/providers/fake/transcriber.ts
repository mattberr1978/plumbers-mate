import type { FileStore, Transcriber } from '../types';

const PREFIX = 'fake://';

/** The simulator "records" a voicemail by saving the caller's typed words as a text file. */
export async function putFakeRecording(files: FileStore, recordingSid: string, text: string): Promise<string> {
  const key = `recordings/${recordingSid}.txt`;
  await files.put(key, new TextEncoder().encode(text), 'text/plain');
  return `${PREFIX}${key}`;
}

export function recordingKeyFromUrl(url: string): string | null {
  return url.startsWith(PREFIX) ? url.slice(PREFIX.length) : null;
}

export function fakeTranscriber(files: FileStore): Transcriber {
  return {
    async transcribe(url) {
      const key = recordingKeyFromUrl(url);
      if (!key) return null;
      const f = await files.get(key);
      return f ? new TextDecoder().decode(f.data) : null;
    },
  };
}
