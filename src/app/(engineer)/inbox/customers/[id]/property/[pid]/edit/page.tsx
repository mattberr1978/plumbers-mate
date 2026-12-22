import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getCustomer, getProperty } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { PropertyForm } from '../property-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Edit property' };

export default async function EditPropertyPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ then?: string; error?: string }> }) {
  const [{ id, pid }, { then, error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = await getCustomer(db, eng.id, id);
  const p = c ? await getProperty(db, eng.id, c.id, pid) : null;
  if (!c || !p) notFound();
  return <PropertyForm eng={eng} c={c} p={p} then={then} error={error} />;
}
