import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording, recordingKeyFromUrl } from '@/providers/fake/transcriber';

let db: Db; let p: Providers;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); });

describe('simulated recordings with real audio', () => {
  it('stores the audio as the recording and the browser transcript alongside it', async () => {
    const audio = { data: new Uint8Array([26, 69, 223, 163, 1, 2]), contentType: 'audio/webm;codecs=opus' };
    const url = await putFakeRecording(p.files, 'REmic1', 'Mrs Patel SE9 4AB no heating', audio);
    const key = recordingKeyFromUrl(url)!;
    expect(key).toBe('recordings/REmic1.webm');
    const stored = await p.files.get(key);
    expect(stored?.contentType).toBe('audio/webm;codecs=opus');
    expect(Array.from(stored!.data)).toEqual([26, 69, 223, 163, 1, 2]);
    expect(await p.transcriber.transcribe(url)).toBe('Mrs Patel SE9 4AB no heating');
  });

  it('picks a file extension from the audio type', async () => {
    const url = await putFakeRecording(p.files, 'REmic2', 'hello', { data: new Uint8Array([1]), contentType: 'audio/mp4' });
    expect(recordingKeyFromUrl(url)).toBe('recordings/REmic2.m4a');
  });

  it('text-only recordings still work as before', async () => {
    const url = await putFakeRecording(p.files, 'REtxt', 'typed words');
    expect(recordingKeyFromUrl(url)).toBe('recordings/REtxt.txt');
    expect(await p.transcriber.transcribe(url)).toBe('typed words');
  });

  it('an audio recording with no transcript transcribes to null', async () => {
    const url = await putFakeRecording(p.files, 'REsilent', '', { data: new Uint8Array([1]), contentType: 'audio/webm' });
    expect(await p.transcriber.transcribe(url)).toBeNull();
  });
});
