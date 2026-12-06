'use client';
import { useEffect, useState } from 'react';

/** "Done. Undo" bar: the action has already happened; Undo is on screen for 6 seconds. */
export function UndoBar({ message, undo }: { message: string; undo: () => void | Promise<void> }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShown(false), 6000);
    return () => clearTimeout(t);
  }, []);
  if (!shown) return null;
  return (
    <div role="status" data-testid="undo-bar" className="flex items-center justify-between gap-3 rounded-[12px] bg-van p-3 pl-4 text-white">
      <span className="font-semibold">{message}</span>
      <form action={undo}><button className="min-h-12 rounded-[10px] border-2 border-white px-4 font-bold">Undo</button></form>
    </div>
  );
}
