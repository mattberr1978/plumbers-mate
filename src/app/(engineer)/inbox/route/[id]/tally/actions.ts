'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { RouteDayError } from '@/server/route-day';
import { requireEngineer } from '@/server/session';
import { moveUndone, undoMove } from '@/server/tally';

/** "Finish early": what wasn't reached goes on the next working day's list. */
export async function finishEarlyAction(dayId: string) {
  const eng = await requireEngineer();
  try {
    await moveUndone(await getDb(), eng, dayId, systemClock);
  } catch (e) {
    if (e instanceof RouteDayError) redirect('/inbox/route');
    throw e;
  }
  redirect(`/inbox/route/${dayId}/tally`);
}

/** Take them back off the later list; `back` is the screen he tapped it on. */
export async function undoMoveAction(dayId: string, back: 'list' | 'tally') {
  const eng = await requireEngineer();
  await undoMove(await getDb(), eng, dayId);
  redirect(`/inbox/route/${dayId}${back === 'tally' ? '/tally' : ''}`);
}
