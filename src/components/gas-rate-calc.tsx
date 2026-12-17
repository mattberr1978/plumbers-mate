'use client';
import { useEffect, useRef, useState } from 'react';
import { againstPlate, gasRate, readingOf, PLATE_TOLERANCE_PCT, type MeterUnits } from '@/domain/gas-rate';

const LENGTHS = [[60, '1 min'], [120, '2 min'], [0, 'Until I stop']] as const;
const box = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-[18px]';
const chip = (on: boolean) => `flex min-h-11 items-center justify-center rounded-[10px] border-2 px-2 font-bold ${on ? 'border-van bg-van text-white' : 'border-steel bg-white'}`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A short beep and a buzz when the timer runs out, so Gary can watch the meter, not the phone. */
function alarm() {
  try { navigator.vibrate?.([300, 150, 300]); } catch { /* not on every phone */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); o.frequency.value = 880; o.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.5);
  } catch { /* no sound is fine */ }
}

/**
 * Gas rate on the appliance page: reading before → timer → reading after → m³/h (or ft³/h) and kW gross and net,
 * checked against the data plate if typed. "Use" puts the kW in the Heat input box of the form round it. Nothing here
 * is sent with the form itself (no names), only the Heat input box is.
 */
export function GasRateCalc() {
  const ref = useRef<HTMLDivElement>(null);
  const [units, setUnits] = useState<MeterUnits>('metric');
  const [length, setLength] = useState<number>(60);
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [plate, setPlate] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [used, setUsed] = useState<string | null>(null);
  const afterBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (startedAt === null) return;
    const t = setInterval(() => {
      const s = (Date.now() - startedAt) / 1000;
      if (length && s >= length) { setElapsed(length); setStartedAt(null); alarm(); afterBox.current?.focus(); }
      else setElapsed(s);
    }, 200);
    return () => clearInterval(t);
  }, [startedAt, length]);

  const running = startedAt !== null;
  const b = readingOf(before); const a = readingOf(after);
  const result = !running && b !== null && a !== null ? gasRate(units, b, a, elapsed) : null;
  const check = result ? againstPlate(result.netKw, readingOf(plate)) : null;
  const unit = units === 'metric' ? 'm³' : 'ft³';

  const applyKw = (kw: number) => {
    const field = ref.current?.closest('form')?.querySelector<HTMLInputElement>('input[name=heatInputKw]');
    if (field) { field.value = String(kw); field.dispatchEvent(new Event('input', { bubbles: true })); }
    setUsed(String(kw));
  };

  return (
    <div ref={ref} className="space-y-3 pb-3" data-testid="gas-rate">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Meter">
        {(['metric', 'imperial'] as const).map((u) => (
          <button key={u} type="button" aria-pressed={units === u} onClick={() => setUnits(u)} className={chip(units === u)}>{u === 'metric' ? 'Metric (m³)' : 'Imperial (ft³)'}</button>
        ))}
      </div>
      <label className="block"><span className="font-semibold">1. Meter reading before</span>
        <input value={before} onChange={(e) => setBefore(e.target.value)} inputMode="decimal" autoComplete="off" className={`${box} mt-1`} data-testid="gr-before" />
      </label>
      <div>
        <span className="font-semibold">2. Time it</span>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {LENGTHS.map(([s, label]) => (
            <button key={s} type="button" disabled={running} aria-pressed={length === s} onClick={() => setLength(s)} className={chip(length === s)}>{label}</button>
          ))}
        </div>
        <p className="mt-2 text-center font-cond text-[44px] leading-none font-bold tabular-nums" aria-live="polite" data-testid="gr-clock">
          {clock(running ? (length ? length - elapsed : elapsed) : elapsed > 0 ? elapsed : length)}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" disabled={running || b === null} onClick={() => { setElapsed(0); setStartedAt(Date.now()); }} className="min-h-12 rounded-[12px] bg-go font-bold text-white disabled:opacity-40" data-testid="gr-start">Start</button>
          <button type="button" disabled={!running} onClick={() => { setElapsed((Date.now() - (startedAt ?? Date.now())) / 1000); setStartedAt(null); afterBox.current?.focus(); }} className="min-h-12 rounded-[12px] bg-alarm font-bold text-white disabled:opacity-40" data-testid="gr-stop">Stop</button>
        </div>
        {b === null && <p className="mt-1 text-sm text-dim">Type the first reading, then Start.</p>}
      </div>
      <label className="block"><span className="font-semibold">3. Meter reading after</span>
        <input ref={afterBox} value={after} onChange={(e) => setAfter(e.target.value)} inputMode="decimal" autoComplete="off" className={`${box} mt-1`} data-testid="gr-after" />
      </label>
      <label className="block"><span className="font-semibold">Data plate input, net kW <span className="font-normal text-dim">(optional)</span></span>
        <input value={plate} onChange={(e) => setPlate(e.target.value)} inputMode="decimal" autoComplete="off" className={`${box} mt-1`} />
      </label>

      {result ? (
        <div className="rounded-[12px] bg-van p-3.5 text-white" data-testid="gr-result">
          <p className="text-[15px] opacity-80">{result.used} {unit} in {Math.round(elapsed)} s = {result.perHour} {unit}/h</p>
          <p className="font-cond text-[30px] leading-tight font-bold">{result.grossKw} kW gross · {result.netKw} kW net</p>
          {check && (
            <p className={`mt-1 font-bold ${check.outside ? 'text-ochre' : ''}`} data-testid="gr-plate">
              {check.pct > 0 ? '+' : ''}{check.pct}% against the data plate{check.outside ? ` – more than ${PLATE_TOLERANCE_PCT}% out, worth a check` : ' ✓'}
            </p>
          )}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => applyKw(result.grossKw)} className="min-h-12 rounded-[10px] bg-white font-bold text-van" data-testid="gr-use-gross">{used === String(result.grossKw) ? 'Put in ✓' : `Use ${result.grossKw} gross`}</button>
            <button type="button" onClick={() => applyKw(result.netKw)} className="min-h-12 rounded-[10px] border-2 border-white font-bold" data-testid="gr-use-net">{used === String(result.netKw) ? 'Put in ✓' : `Use ${result.netKw} net`}</button>
          </div>
        </div>
      ) : (
        !running && b !== null && a !== null && elapsed > 0 && <p className="font-semibold text-alarm" role="alert">Those readings don’t add up – the second should be higher than the first.</p>
      )}
      <p className="text-[13px] text-dim">Natural gas, 10.76 kWh/m³ (1,040 Btu/ft³) gross; net = gross ÷ 1.11. Make sure nothing else is burning gas.</p>
    </div>
  );
}
