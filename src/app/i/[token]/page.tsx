import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getInstallPage } from '@/server/install';
import InstallForm from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Boiler quote details', robots: { index: false } };

export default async function InstallPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getInstallPage(await getDb(), token);
  if (!page) notFound();
  return (
    <main className="mx-auto max-w-md space-y-6 p-5">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">{page.businessName}</p>
        {page.photosOnly ? (
          <>
            <h1 className="text-2xl font-bold">Photos of your boiler for {page.ownerFirstName}</h1>
            <p className="text-slate-700">{page.ownerFirstName} can see what you’ve got before calling you back. Send what you can – every photo is optional.</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Help {page.ownerFirstName} quote for your new boiler</h1>
            <p className="text-slate-700">A few quick details and photos mean a more accurate quote when {page.ownerFirstName} calls you back.</p>
          </>
        )}
      </header>
      <InstallForm token={token} first={page.ownerFirstName} photoCount={page.photoCount} answers={page.answers} photosOnly={page.photosOnly} boilerPhotos={page.boilerPhotos} />
    </main>
  );
}
