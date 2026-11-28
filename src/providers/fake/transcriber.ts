import type { FileStore, Transcriber } from '../types';

const PREFIX = 'fake://';

const AUDIO_EXT: [RegExp, string][] = [
  [/^audio\/webm/, 'webm'],
  [/^audio\/(mp4|m4a|x-m4a|aac)/, 'm4a'],
  [/^audio\/ogg/, 'ogg'],
  [/^audio\/(mpeg|mp3)/, 'mp3'],
  [/^audio\/wav/, 'wav'],
];

/**
 * The simulator "records" a voicemail. With voice mode, `audio` is the real microphone recording and
 * `text` is what the browser's speech recognition heard; without it, `text` is what was typed.
 * The transcript is kept in a text file next to the audio, where the fake transcriber finds it.
 */
export async function putFakeRecording(
  files: FileStore,
  recordingSid: string,
  text: string,
  audio?: { data: Uint8Array; contentType: string },
): Promise<string> {
  const transcriptKey = `recordings/${recordingSid}.txt`;
  if (!audio) {
    await files.put(transcriptKey, new TextEncoder().encode(text), 'text/plain');
    return `${PREFIX}${transcriptKey}`;
  }
  const ext = AUDIO_EXT.find(([re]) => re.test(audio.contentType))?.[1] ?? 'audio';
  const audioKey = `recordings/${recordingSid}.${ext}`;
  await files.put(audioKey, audio.data, audio.contentType);
  if (text.trim()) await files.put(transcriptKey, new TextEncoder().encode(text.trim()), 'text/plain');
  return `${PREFIX}${audioKey}`;
}

export function recordingKeyFromUrl(url: string): string | null {
  return url.startsWith(PREFIX) ? url.slice(PREFIX.length) : null;
}

export function fakeTranscriber(files: FileStore): Transcriber {
  return {
    async transcribe(url) {
      const key = recordingKeyFromUrl(url);
      if (!key) return null;
      const f = await files.get(key.replace(/\.[^./]+$/, '.txt'));
      const text = f ? new TextDecoder().decode(f.data).trim() : '';
      return text || null;
    },
  };
}
