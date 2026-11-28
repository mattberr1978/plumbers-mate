'use client';

/* Browser speech for the simulator's voice mode: speak prompts, beep, record the mic and transcribe it. */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function voiceSupport() {
  if (typeof window === 'undefined') return { speak: false, record: false, transcribe: false };
  return {
    speak: 'speechSynthesis' in window,
    record: !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined',
    transcribe: !!recognitionCtor(),
  };
}

function britishVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices();
  const gb = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === 'en-gb');
  // Prefer voices installed on the computer: Chrome's online "Google" voices go silent on long sentences.
  return gb.find((v) => v.localService) ?? gb[0] ?? voices.find((v) => v.lang.toLowerCase().startsWith('en') && v.localService) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en'));
}

/** Chrome loads voices asynchronously; wait briefly for them the first time. */
function voicesReady(): Promise<void> {
  if (speechSynthesis.getVoices().length) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 1500);
    speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

/** Split into sentences: short utterances avoid Chrome cutting speech off part-way. */
export function sentences(lines: string[]): string[] {
  return lines.flatMap((l) => l.match(/[^.!?]+[.!?]*/g) ?? [l]).map((x) => x.trim()).filter(Boolean);
}

let speakToken = 0;

/** Speak lines one after another; resolves when finished, cancelled, or timed out. */
export async function speak(lines: string[]): Promise<void> {
  if (!('speechSynthesis' in window) || !lines.length) return;
  const token = ++speakToken;
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
    // Chrome drops speech queued immediately after cancel().
    await new Promise((r) => setTimeout(r, 100));
  }
  await voicesReady();
  const voice = britishVoice();
  for (const text of sentences(lines)) {
    if (token !== speakToken) return; // a newer speak/stop happened
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      u.rate = 1.05;
      if (voice) u.voice = voice;
      // Some browsers never fire onend (e.g. no voices), so don't wait forever.
      const t = setTimeout(resolve, text.split(/\s+/).length * 500 + 2500);
      u.onend = u.onerror = () => { clearTimeout(t); resolve(); };
      speechSynthesis.resume(); // Chrome can get stuck in a paused state
      speechSynthesis.speak(u);
    });
  }
}

/** Call from a click: unlocks speech in the browser and confirms the speakers work. */
export function testSpeech(): Promise<void> {
  return speak(['Voice mode is on. You should hear this through your speakers.']);
}

export function stopSpeaking() {
  speakToken++;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

export async function beep(): Promise<void> {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.15;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  await new Promise((r) => setTimeout(r, 400));
  osc.stop();
  await ctx.close();
}

export interface VoicemailRecording {
  stop(): Promise<{ audio: Blob | null; transcript: string; seconds: number }>;
}

/** Record the mic and, where the browser supports it, transcribe live. `onText` gets the running transcript. */
export async function recordVoicemail(onText: (text: string) => void, maxSeconds = 120): Promise<VoicemailRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const started = Date.now();
  recorder.start(250);

  let finalText = '';
  let interim = '';
  let listening = true;
  const Ctor = recognitionCtor();
  const rec = Ctor ? new Ctor() : null;
  if (rec) {
    rec.lang = 'en-GB';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += `${r[0].transcript.trim()} `;
        else interim += r[0].transcript;
      }
      onText(`${finalText}${interim}`.trim());
    };
    rec.onerror = () => {};
    rec.onend = () => {
      if (listening) {
        try { rec.start(); } catch { /* already started */ }
      }
    };
    rec.start();
  }

  const timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), maxSeconds * 1000);

  return {
    stop: () =>
      new Promise((resolve) => {
        listening = false;
        clearTimeout(timer);
        const finish = () => {
          stream.getTracks().forEach((t) => t.stop());
          // Give the recogniser a moment to deliver its last words.
          setTimeout(() => {
            try { rec?.stop(); } catch { /* ignore */ }
            resolve({
              audio: chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null,
              transcript: `${finalText}${interim}`.trim(),
              seconds: Math.round((Date.now() - started) / 1000),
            });
          }, 600);
        };
        if (recorder.state === 'inactive') finish();
        else {
          recorder.onstop = finish;
          recorder.stop();
        }
      }),
  };
}
