'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { addFeedback, FeedbackInputSchema } from '@/server/feedback';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';

export async function saveFeedbackAction(form: FormData) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'feedback')) redirect('/inbox');
  const kind = form.get('kind') === 'answer' ? 'answer' : 'idea';
  const input = kind === 'answer'
    ? { kind, questionId: String(form.get('questionId') ?? ''), text: String(form.get('text') ?? '') }
    : { kind, text: String(form.get('text') ?? '') };
  const parsed = FeedbackInputSchema.safeParse(input);
  const back = kind === 'answer' ? `#q-${encodeURIComponent(String(form.get('questionId') ?? ''))}` : '#idea';
  if (!parsed.success) redirect(`/inbox/feedback?error=${encodeURIComponent(parsed.error.issues[0].message)}${back}`);
  await addFeedback(eng, parsed.data);
  revalidatePath('/inbox/feedback');
  redirect(`/inbox/feedback?saved=${kind === 'answer' ? encodeURIComponent(String(form.get('questionId'))) : 'idea'}${back}`);
}
