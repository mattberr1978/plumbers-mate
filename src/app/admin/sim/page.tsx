import { getDb } from '@/db/client';
import { engineers } from '@/db/schema';
import Simulator from './simulator';
import { isFeatureOn } from '@/server/features';

export const dynamic = 'force-dynamic';

export default async function SimPage({ searchParams }: { searchParams: Promise<{ engineer?: string }> }) {
  const { engineer } = await searchParams;
  const db = await getDb();
  const engs = await db.select({ id: engineers.id, slug: engineers.slug, name: engineers.businessName, number: engineers.businessNumber, mobile: engineers.mobileNumber, settings: engineers.settings }).from(engineers).orderBy(engineers.createdAt);
  // F1: the WhatsApp box only shows for engineers with the whatsapp feature on.
  const list = engs.map(({ settings, ...e }) => ({ ...e, whatsapp: isFeatureOn({ settings }, 'whatsapp') }));
  const fromSite = engineer ? engs.find((e) => e.slug === engineer) : undefined;
  return (
    <main className="mx-auto max-w-6xl p-4">
      <h1 className="text-2xl font-bold">Phone simulator</h1>
      <p className="text-sm text-slate-600 mb-4">Demo mode: play the customer. Nothing is really sent — the outbox shows what would have been.</p>
      {fromSite && (
        <p className="mb-4 rounded-lg bg-orange-50 p-3 text-orange-900">
          📞 You tapped <b>Call</b> on {fromSite.name}’s website. In the demo this rings the simulator – press <b>Call</b> below.
        </p>
      )}
      <Simulator engineers={list} initialEngineerId={fromSite?.id} />
    </main>
  );
}
