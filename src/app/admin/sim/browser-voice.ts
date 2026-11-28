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
  return voices.find((v) => v.lang === 'en-GB' && /female|Serena|Kate|Martha|Google UK English Female/i.test(v.name)) ?? voices.find((v) => v.lang === 'en-GB');
}

/** Speak lines one after another; resolves when finished (or cancelled). */
export function speak(lines: string[]): Promise<void> {
  if (!('speechSynthesis' in window) || !lines.length) return Promise.resolve();
  speechSynthesis.cancel();
  return new Promise((resolve) => {
    // Some browsers never fire onend (e.g. no voices installed), so don't wait forever.
    const words = lines.join(' ').split(/\s+/).length;
    const fallback = setTimeout(resolve, words * 450 + 3000);
    const done = () => { clearTimeout(fallback); resolve(); };
    lines.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      u.rate = 1.05;
      const v = britishVoice();
      if (v) u.voice = v;
      if (i === lines.length - 1) {
        u.onend = done;
        u.onerror = done;
      }
      speechSynthesis.speak(u);
    });
  });
}

export function stopSpeaking() {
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
