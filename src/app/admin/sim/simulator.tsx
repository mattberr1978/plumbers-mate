'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fromZonedTime } from 'date-fns-tz';
import type { SimStep } from '@/lib/twiml-read';
import { clearOutbox, listOutbox, runCron, simAnswerBridge, simCallStatus, simRecord, simRecordAudio, simSms, simVoice, simWhatsApp, type OutboxRow, type SimResult } from './actions';
import { beep, recordVoicemail, speak, stopSpeaking, testSpeech, voiceSupport, type VoicemailRecording } from './browser-voice';

interface Eng { id: string; slug: string; name: string; number: string; mobile: string; whatsapp?: boolean }

const CALLERS = [
  { label: 'Mobile 07700 900555', value: '+447700900555' },
  { label: 'Mobile 07700 900556', value: '+447700900556' },
  { label: 'Landline 020 8318 1234', value: '+442083181234' },
  { label: 'Withheld', value: 'anonymous' },
];

const TIME_PRESETS = [
  { label: 'Real time (now)', value: '' },
  { label: 'Wed 10:00 – Gary on council job', value: '2026-12-02T10:00' },
  { label: 'Wed 16:00 – Gary answering', value: '2026-12-02T16:00' },
  { label: 'Fri 17:30', value: '2026-12-04T17:30' },
  { label: 'Sat 11:00', value: '2026-12-05T11:00' },
];

type Pending =
  | { kind: 'gather'; action: string; redirect?: string }
  | { kind: 'record'; action: string }
  | { kind: 'dial'; action?: string; screenUrl?: string; number: string }
  | { kind: 'connected' }
  | { kind: 'ended' }
  | null;

interface LogLine { who: 'caller' | 'system' | 'gary' | 'note'; text: string }

export default function Simulator({ engineers, initialEngineerId }: { engineers: Eng[]; initialEngineerId?: string }) {
  const [engId, setEngId] = useState(initialEngineerId ?? engineers[0]?.id ?? '');
  const eng = engineers.find((e) => e.id === engId);
  const [caller, setCaller] = useState(CALLERS[0].value);
  const [customCaller, setCustomCaller] = useState('');
  const [localTime, setLocalTime] = useState(TIME_PRESETS[1].value);
  const [callSid, setCallSid] = useState<string | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [pending, setPending] = useState<Pending>(null);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [smsBody, setSmsBody] = useState('');
  const [waBody, setWaBody] = useState('');
  const [waPhoto, setWaPhoto] = useState<File | null>(null);
  const waPhotoRef = useRef<HTMLInputElement>(null);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [cronResult, setCronResult] = useState('');
  const [voiceMode, setVoiceMode] = useState(false);
  const [support, setSupport] = useState({ speak: false, record: false, transcribe: false });
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState('');
  const recRef = useRef<VoicemailRecording | null>(null);
  useEffect(() => setSupport(voiceSupport()), []);

  const from = customCaller.trim() || caller;
  const now = useMemo(() => (localTime ? fromZonedTime(localTime, 'Europe/London').toISOString() : null), [localTime]);

  const [callStatusText, setCallStatusText] = useState('');
  const refresh = useCallback(async () => {
    setOutbox(await listOutbox());
    if (engId) setCallStatusText(await simCallStatus(engId, now));
  }, [engId, now]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [refresh]);

  const base = (sid: string) => ({ CallSid: sid, From: from, To: eng?.number ?? '' });
  const add = (lines: LogLine[]) => setLog((l) => [...l, ...lines]);

  /** Show what the caller hears and work out what they can do next. */
  function apply(result: SimResult) {
    const lines: LogLine[] = [];
    let next: Pending = { kind: 'connected' };
    const steps: SimStep[] = result.steps;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.type === 'say') lines.push({ who: 'system', text: s.text });
      if (s.type === 'gather') {
        const after = steps[i + 1];
        next = { kind: 'gather', action: s.action, redirect: after?.type === 'redirect' ? after.url : undefined };
        break;
      }
      if (s.type === 'record') { next = { kind: 'record', action: s.action }; break; }
      if (s.type === 'dial') { next = { kind: 'dial', action: s.action, screenUrl: s.screenUrl, number: s.number }; lines.push({ who: 'note', text: `Ringing Gary on ${s.number}…` }); break; }
      if (s.type === 'hangup') { next = { kind: 'ended' }; break; }
      if (s.type === 'redirect') { next = { kind: 'gather', action: s.url }; break; }
    }
    if (steps.length === 0) lines.push({ who: 'note', text: 'Connected — live call with Gary.' });
    add(lines);
    setPending(next);
    if (voiceMode) {
      const spoken = lines.filter((l) => l.who === 'system').map((l) => l.text);
      speak(spoken).then(() => {
        if (next?.kind === 'record') startMic();
      });
    }
    return next;
  }

  async function startMic() {
    setMicError('');
    try {
      await beep();
      setWords('');
      recRef.current = await recordVoicemail(setWords);
      setRecording(true);
    } catch (e) {
      setMicError(`Couldn't use the microphone: ${(e as Error).message}. Type the message instead.`);
    }
  }

  const [error, setError] = useState('');
  async function run<T>(fn: () => Promise<T>) {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (e) {
      setError(`Something went wrong: ${(e as Error).message || 'server error'}. Try again, or reload the page.`);
    } finally {
      setBusy(false);
      refresh();
    }
  }

  const startCall = () => run(async () => {
    const sid = `CAsim_${crypto.randomUUID()}`;
    setCallSid(sid);
    setLog([{ who: 'note', text: `${from} calls ${eng?.name} (${eng?.number})` }]);
    apply(await simVoice('/api/voice/incoming', base(sid), now));
  });

  const hangUp = () => run(async () => {
    if (!callSid) return;
    stopSpeaking();
    if (recRef.current && pending?.kind === 'record') {
      // Hanging up mid-voicemail still delivers the message, like a real phone.
      await finishVoicemail();
      return;
    }
    add([{ who: 'note', text: 'Call ended.' }]);
    await simVoice('/api/voice/status', { ...base(callSid), CallStatus: 'completed' }, now);
    setPending(null);
    setCallSid(null);
  });

  const press = (digit: string | null) => run(async () => {
    if (!callSid || pending?.kind !== 'gather') return;
    stopSpeaking();
    if (digit === null) {
      add([{ who: 'caller', text: '(presses nothing)' }]);
      apply(await simVoice(pending.redirect ?? pending.action, base(callSid), now));
    } else {
      add([{ who: 'caller', text: `presses ${digit}` }]);
      apply(await simVoice(pending.action, { ...base(callSid), Digits: digit }, now));
    }
  });

  async function finishVoicemail() {
    if (!callSid || pending?.kind !== 'record' || !recRef.current) return;
    const { audio, transcript, seconds } = await recRef.current.stop();
    recRef.current = null;
    setRecording(false);
    const text = words.trim() || transcript;
    add([{ who: 'caller', text: `🎙 ${seconds}s recording — “${text || '(no words recognised)'}”` }]);
    const fd = new FormData();
    fd.set('action', pending.action);
    fd.set('params', JSON.stringify(base(callSid)));
    fd.set('words', text);
    fd.set('seconds', String(seconds));
    if (now) fd.set('now', now);
    if (audio) fd.set('audio', new File([audio], 'voicemail', { type: audio.type }));
    const next = apply(await simRecordAudio(fd));
    setWords('');
    if (next?.kind === 'ended') {
      await simVoice('/api/voice/status', { ...base(callSid), CallStatus: 'completed' }, now);
      setCallSid(null);
    }
  }

  const stopRecording = () => run(finishVoicemail);

  const leaveMessage = () => run(async () => {
    if (!callSid || pending?.kind !== 'record') return;
    add([{ who: 'caller', text: `“${words}”` }]);
    const next = apply(await simRecord(pending.action, base(callSid), words, now));
    setWords('');
    if (next?.kind === 'ended') {
      await simVoice('/api/voice/status', { ...base(callSid), CallStatus: 'completed' }, now);
      setCallSid(null);
    }
  });

  const garyAnswers = (accept: boolean) => run(async () => {
    if (!callSid || pending?.kind !== 'dial') return;
    if (accept) {
      const child = `CAsim_child_${crypto.randomUUID()}`;
      const screen = await simVoice(pending.screenUrl ?? '/api/voice/screen', { CallSid: child, ParentCallSid: callSid, To: pending.number }, now);
      const garyHears = screen.steps.filter((s) => s.type === 'say').map((s) => (s as { text: string }).text);
      add(garyHears.map((text) => ({ who: 'gary' as const, text: `hears: ${text}` })));
      if (voiceMode) await speak(garyHears);
      add([{ who: 'gary', text: 'presses 1' }]);
      await simVoice('/api/voice/screen-result', { CallSid: child, ParentCallSid: callSid, Digits: '1' }, now);
      add([{ who: 'note', text: 'Connected — live call with Gary. Hang up to finish.' }]);
      setPending({ kind: 'connected' });
    } else {
      add([{ who: 'gary', text: `doesn't answer` }]);
      apply(await simVoice(pending.action ?? '/api/voice/after-dial', { ...base(callSid), DialCallStatus: 'no-answer' }, now));
    }
  });

  // Number keys 1–5 work as the phone keypad while the menu is waiting.
  useEffect(() => {
    if (pending?.kind !== 'gather') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (/^[1-3]$/.test(e.key)) { stopSpeaking(); press(e.key); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sendSms = () => run(async () => {
    if (!eng || !smsBody.trim()) return;
    await simSms(from, eng.number, smsBody, now);
    setSmsBody('');
  });

  const sendWhatsApp = () => run(async () => {
    if (!eng || (!waBody.trim() && !waPhoto)) return;
    const form = new FormData();
    form.set('from', from); form.set('to', eng.number); form.set('body', waBody);
    if (now) form.set('now', now);
    if (waPhoto) form.set('photo', waPhoto);
    const res = await simWhatsApp(form);
    if (!res.ok) throw new Error(res.error ?? 'Could not send');
    setWaBody(''); setWaPhoto(null);
    if (waPhotoRef.current) waPhotoRef.current.value = '';
  });

  const answerBridge = (row: OutboxRow) => run(async () => {
    const p = row.payload as { enquiryId: string; callerId: string; customer: string };
    const res = await simAnswerBridge(p.enquiryId, p.callerId, now);
    const dial = res.steps.find((s) => s.type === 'dial');
    alertLine(dial && dial.type === 'dial' ? `Gary answered — now connecting to ${dial.number} (they see ${p.callerId})` : 'Could not connect');
  });
  const alertLine = (t: string) => setCronResult(t);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800 md:col-span-2">{error}</p>}
      <section className="space-y-4">
        <div className="rounded-xl border p-4 space-y-3">
          <label className="block text-sm font-medium">Engineer
            <select className="mt-1 w-full rounded border p-2" value={engId} onChange={(e) => setEngId(e.target.value)}>
              {engineers.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.number})</option>)}
            </select>
            {callStatusText && <span className="mt-1 block text-sm text-slate-600" data-testid="sim-call-status">{eng?.name.split(' ')[0]}’s calls: <b>{callStatusText}</b> <span className="text-slate-400">(set in his inbox → Hours)</span></span>}
          </label>
          <label className="block text-sm font-medium">Caller
            <select className="mt-1 w-full rounded border p-2" value={caller} onChange={(e) => setCaller(e.target.value)}>
              {CALLERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <input className="mt-1 w-full rounded border p-2" placeholder="…or type any number" value={customCaller} onChange={(e) => setCustomCaller(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">Pretend time (London)
            <select className="mt-1 w-full rounded border p-2" value={TIME_PRESETS.some((t) => t.value === localTime) ? localTime : 'custom'} onChange={(e) => e.target.value !== 'custom' && setLocalTime(e.target.value)}>
              {TIME_PRESETS.map((t) => <option key={t.label} value={t.value}>{t.label}</option>)}
              <option value="custom">Custom…</option>
            </select>
            <input type="datetime-local" className="mt-1 w-full rounded border p-2" value={localTime} onChange={(e) => setLocalTime(e.target.value)} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={voiceMode} disabled={!support.speak} onChange={(e) => { setVoiceMode(e.target.checked); if (e.target.checked) testSpeech(); else stopSpeaking(); }} />
            <span>
              <b>🎙 Voice mode</b> – hear the call through your speakers and leave the voicemail with your microphone.
              {!support.speak && <span className="block text-red-700">This browser can’t speak. Use Chrome, Edge or Safari.</span>}
              {support.speak && !support.transcribe && <span className="block text-amber-700">This browser can record but not transcribe – you’ll type what you said.</span>}
              {voiceMode && <button type="button" onClick={() => testSpeech()} className="mt-1 block text-sm underline">🔊 Test sound</button>}
            </span>
          </label>
        </div>

        <div className="rounded-xl border p-4 space-y-3">
          <div className="flex gap-2">
            <button disabled={busy || !!callSid || !eng} onClick={startCall} className="rounded-lg bg-green-600 px-4 py-2 font-semibold text-white disabled:opacity-40">📞 Call</button>
            <button disabled={busy || !callSid} onClick={hangUp} className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white disabled:opacity-40">Hang up</button>
          </div>
          <ol className="space-y-1 text-sm" data-testid="call-log">
            {log.map((l, i) => (
              <li key={i} className={l.who === 'system' ? 'text-slate-800' : l.who === 'caller' ? 'text-blue-700' : l.who === 'gary' ? 'text-purple-700' : 'text-slate-500 italic'}>
                {l.who === 'system' ? '🔊 ' : l.who === 'caller' ? '🙋 ' : l.who === 'gary' ? '👷 Gary ' : ''}{l.text}
              </li>
            ))}
          </ol>
          {callSid && pending?.kind === 'gather' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3'].map((d) => <button key={d} disabled={busy} onClick={() => press(d)} className="rounded border py-3 text-lg font-bold">{d}</button>)}
              </div>
              <button disabled={busy} onClick={() => press(null)} className="text-sm underline">Press nothing</button>
            </div>
          )}
          {callSid && pending?.kind === 'record' && voiceMode && support.record && (
            <div className="space-y-2 rounded-lg bg-red-50 p-3">
              {recording ? (
                <>
                  <p className="font-semibold text-red-700"><span className="animate-pulse">●</span> Recording – speak your message now</p>
                  <textarea aria-label="What the browser heard" className="w-full rounded border p-2" rows={3} value={words} onChange={(e) => setWords(e.target.value)} placeholder="What you say appears here…" />
                  <button disabled={busy} onClick={stopRecording} className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white">Finish message</button>
                </>
              ) : (
                <button disabled={busy} onClick={() => startMic()} className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white">🎙 Start recording</button>
              )}
              {micError && <p className="text-sm text-red-700">{micError}</p>}
            </div>
          )}
          {callSid && pending?.kind === 'record' && !(voiceMode && support.record && !micError) && (
            <div className="space-y-2">
              <textarea aria-label="What the caller says" className="w-full rounded border p-2" rows={3} placeholder="What the caller says, e.g. Hi it's Tom Reed, SE3 7AA, I'd like a new combi" value={words} onChange={(e) => setWords(e.target.value)} />
              <button disabled={busy || !words.trim()} onClick={leaveMessage} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-40">Leave message</button>
            </div>
          )}
          {callSid && pending?.kind === 'dial' && (
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => garyAnswers(true)} className="rounded-lg bg-purple-700 px-4 py-2 text-white">Gary accepts</button>
              <button disabled={busy} onClick={() => garyAnswers(false)} className="rounded-lg border px-4 py-2">Gary ignores</button>
            </div>
          )}
        </div>

        <div className="rounded-xl border p-4 space-y-2">
          <h2 className="font-semibold">Customer sends a text</h2>
          <textarea aria-label="Inbound SMS" className="w-full rounded border p-2" rows={2} value={smsBody} onChange={(e) => setSmsBody(e.target.value)} placeholder="e.g. SE3 7AA, or STOP" />
          <button disabled={busy || !smsBody.trim()} onClick={sendSms} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-40">Send text from {from}</button>
        </div>

        {eng?.whatsapp && (
          <div className="rounded-xl border border-green-300 p-4 space-y-2" data-testid="sim-whatsapp">
            <h2 className="font-semibold">Customer sends a WhatsApp</h2>
            <textarea aria-label="Inbound WhatsApp" className="w-full rounded border p-2" rows={2} value={waBody} onChange={(e) => setWaBody(e.target.value)} placeholder="e.g. Boiler says F28, no heating. SE13 5AB" />
            <label className="block text-sm">Photo (optional)
              <input ref={waPhotoRef} type="file" accept="image/*" aria-label="WhatsApp photo" className="mt-1 block w-full text-sm" onChange={(e) => setWaPhoto(e.target.files?.[0] ?? null)} />
            </label>
            <button disabled={busy || (!waBody.trim() && !waPhoto)} onClick={sendWhatsApp} className="rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-40">Send WhatsApp from {from}</button>
          </div>
        )}

        <div className="rounded-xl border p-4 space-y-2">
          <h2 className="font-semibold">Scheduled jobs</h2>
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => run(async () => setCronResult(await runCron('digest', now)))} className="rounded-lg border px-3 py-2">Run 3pm digest now</button>
            <button disabled={busy} onClick={() => run(async () => setCronResult(await runCron('retention', now)))} className="rounded-lg border px-3 py-2">Run retention</button>
            <button disabled={busy} onClick={() => run(async () => setCronResult(await runCron('reviews', now)))} className="rounded-lg border px-3 py-2">Send review texts</button>
          </div>
          {cronResult && <p className="text-sm text-slate-600">{cronResult}</p>}
        </div>
      </section>

      <section className="rounded-xl border p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Outbox — what would have been sent</h2>
          <button onClick={() => run(clearOutbox)} className="text-sm underline">Clear</button>
        </div>
        <ul className="mt-3 space-y-2" data-testid="outbox">
          {outbox.length === 0 && <li className="text-sm text-slate-500">Nothing yet.</li>}
          {outbox.map((row) => {
            const p = row.payload as Record<string, string>;
            const time = new Date(row.createdAt).toLocaleTimeString('en-GB', { timeZone: 'Europe/London' });
            return row.kind === 'sms' && p.channel === 'whatsapp' ? (
              <li key={row.id} className="rounded-lg bg-green-50 p-3 text-sm" data-testid="outbox-whatsapp">
                <div className="text-xs text-slate-500">🟢 WhatsApp {time} · from {p.from} → <b>{p.to}</b></div>
                <div className="whitespace-pre-wrap break-words">{p.body}</div>
              </li>
            ) : row.kind === 'sms' ? (
              <li key={row.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-xs text-slate-500">💬 SMS {time} · from {p.from} → <b>{p.to}</b></div>
                <div className="whitespace-pre-wrap break-words">{p.body}</div>
              </li>
            ) : row.kind === 'email' ? (
              <li key={row.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-xs text-slate-500">✉️ Email {time} → <b>{p.to}</b> · {p.subject}</div>
                <div className="whitespace-pre-wrap break-words">{p.body}</div>
              </li>
            ) : (
              <li key={row.id} className="rounded-lg bg-purple-50 p-3 text-sm">
                <div className="text-xs text-slate-500">📞 Call-back {time}</div>
                <div>Ringing Gary ({p.engineerMobile}) to connect him to <b>{p.customer}</b>, showing {p.callerId}</div>
                <button onClick={() => answerBridge(row)} className="mt-2 rounded bg-purple-700 px-3 py-1 text-white">Answer as Gary</button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
