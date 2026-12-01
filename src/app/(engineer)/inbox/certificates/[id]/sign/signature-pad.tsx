'use client';
import { useEffect, useRef, useState } from 'react';

/** Draw a signature with a finger. The strokes (points on a 0–1 grid) go into a hidden field. */
export function SignaturePad({ name, label }: { name: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const [value, setValue] = useState('[]');

  const draw = () => {
    const c = canvas.current!; const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#14213d';
    for (const s of strokes.current) { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(x * c.width, y * c.height) : ctx.moveTo(x * c.width, y * c.height))); ctx.stroke(); }
  };
  useEffect(() => {
    const c = canvas.current!; c.width = c.offsetWidth * 2; c.height = c.offsetHeight * 2;
    let down = false;
    const pt = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
    const start = (e: PointerEvent) => { down = true; c.setPointerCapture(e.pointerId); strokes.current.push([pt(e)]); e.preventDefault(); };
    const move = (e: PointerEvent) => { if (!down) return; strokes.current[strokes.current.length - 1].push(pt(e)); draw(); };
    const end = () => { if (!down) return; down = false; setValue(JSON.stringify(strokes.current.map((s) => s.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])))); };
    c.addEventListener('pointerdown', start); c.addEventListener('pointermove', move); c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    return () => { c.removeEventListener('pointerdown', start); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', end); c.removeEventListener('pointercancel', end); };
  }, []);

  return (
    <div className="space-y-2">
      <p className="font-semibold">{label}</p>
      <canvas ref={canvas} data-testid={`pad-${name}`} role="img" aria-label={`${label} – draw here with your finger`} className="h-40 w-full touch-none rounded-[12px] border-2 border-dashed border-steel bg-white" />
      <input type="hidden" name={name} value={value} />
      <button type="button" onClick={() => { strokes.current = []; setValue('[]'); draw(); }} className="min-h-12 font-semibold underline">Clear and start again</button>
    </div>
  );
}
