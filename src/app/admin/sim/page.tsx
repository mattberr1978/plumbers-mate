import { getDb } from '@/db/client';
import { engineers } from '@/db/schema';
import Simulator from './simulator';

export const dynamic = 'force-dynamic';

export default async function SimPage() {
  const db = await getDb();
  const engs = await db.select({ id: engineers.id, name: engineers.businessName, number: engineers.businessNumber, mobile: engineers.mobileNumber }).from(engineers).orderBy(engineers.createdAt);
  return (
    <main className="mx-auto max-w-6xl p-4">
      <h1 className="text-2xl font-bold">Phone simulator</h1>
      <p className="text-sm text-slate-600 mb-4">Demo mode: play the customer. Nothing is really sent — the outbox shows what would have been.</p>
      <Simulator engineers={engs} />
    </main>
  );
}
