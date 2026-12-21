import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { firstIncompleteBusinessHref, getSavedBusiness } from '@/server/business';
import { requireEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

/** UX3: "fill in your business details" links land here and go straight to the first section without a tick. */
export default async function BusinessStart() {
  const eng = await requireEngineer();
  redirect(firstIncompleteBusinessHref(await getSavedBusiness(await getDb(), eng.id)));
}
