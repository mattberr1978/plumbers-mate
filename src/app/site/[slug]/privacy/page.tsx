import Link from 'next/link';
import { notFound } from 'next/navigation';
import { engineerForSite } from '@/server/site-data';
import { backupPassphrase } from '@/server/backup';
import { ROUTE_STOP_RETENTION_DAYS } from '@/domain/retention';
import { isFeatureOn } from '@/server/features';
import { dataProcessors } from '@/server/site';

export const dynamic = 'force-dynamic';

export default async function Privacy({ params }: { params: Promise<{ slug: string }> }) {
  const eng = await engineerForSite((await params).slug);
  if (!eng) notFound();
  const days = eng.settings.retentionDays;
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6 text-slate-700">
      <Link href={`/site/${eng.slug}`} className="underline">← Back</Link>
      <h1 className="text-3xl font-bold text-slate-900">Privacy notice</h1>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Template – {eng.businessName} should check this with their own advisor before going live.</p>
      <p>{eng.businessName} (“we”) uses the details you give us – your name, phone number, postcode, messages, voicemail recordings and any photos – only to respond to your enquiry and carry out the work you ask for.</p>
      <h2 className="text-xl font-bold text-slate-900">Calls and texts</h2>
      <p>When we can’t answer, calls go to voicemail. Your message is recorded and turned into text so we can call you back. We send texts to confirm your enquiry. Reply STOP to stop texts.</p>
      <h2 className="text-xl font-bold text-slate-900">How long we keep it</h2>
      <p>Voicemail recordings and photos are deleted after {days} days. Basic enquiry records are kept as needed for our business records.</p>
      {isFeatureOn(eng, 'routeDay') && <p>If a landlord or contractor sends us your address on a list of visits, we remove the address, our notes and any photos {ROUTE_STOP_RETENTION_DAYS} days after the visit. We keep the job number, the date, what was done and what we were paid.</p>}
      {backupPassphrase() && <p>Locked backup copies, kept in case something goes wrong, can last up to six weeks longer.</p>}
      <h2 className="text-xl font-bold text-slate-900">Who we share it with</h2>
      <p>These service providers process your details on our behalf:</p>
      <ul className="list-disc pl-6">{dataProcessors(!!process.env.ANTHROPIC_API_KEY).map((d) => <li key={d}>{d}</li>)}</ul>
      <p>We don’t sell your data.</p>
      <h2 className="text-xl font-bold text-slate-900">Your rights</h2>
      <p>You can ask to see, correct or delete your details by calling or texting {eng.businessName}. You can also complain to the Information Commissioner’s Office (ico.org.uk).</p>
    </main>
  );
}
