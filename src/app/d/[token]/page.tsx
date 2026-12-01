import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getPublicDocument } from '@/server/documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your document', robots: { index: false, follow: false } };

export default async function PublicDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await getPublicDocument(await getDb(), token);
  if (!doc) notFound();
  return (
    <main className="mx-auto max-w-md space-y-5 p-5">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">{doc.businessName}</p>
        <h1 className="text-2xl font-bold">Your {doc.label.toLowerCase()}</h1>
        <p className="text-slate-700">{doc.number}</p>
      </header>
      <a href={`/d/${token}/pdf`} className="flex min-h-14 items-center justify-center rounded-xl bg-slate-900 text-lg font-bold text-white">Open the PDF</a>
      <p className="text-sm text-slate-600">Please keep a copy. If anything looks wrong, call {doc.businessName}.</p>
    </main>
  );
}
