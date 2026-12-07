import Link from 'next/link';
import { cookies } from 'next/headers';
import { getDb } from '@/db/client';
import { homeLinks } from '@/server/home';
import { pickReferrer, TRADES, CONSENT_COPY, asSource } from '@/domain/referrals';
import { referrerFor } from '@/server/referrals';
import RefCookie from '@/components/ref-cookie';
import { tryPlumbersMateAction } from './try/actions';

// Decided when the page is asked for, so the live copy never shows the demo links.
export const dynamic = 'force-dynamic';

const box = 'w-full rounded-lg border-2 border-slate-300 bg-white p-3 text-base';

export default async function Home({ searchParams }: { searchParams: Promise<{ ref?: string; src?: string; thanks?: string; error?: string }> }) {
  const { intro, links } = homeLinks();
  const q = await searchParams;
  // The Try form only appears for a valid link from an engineer who has Referral rewards switched on.
  const ref = pickReferrer((await cookies()).get('pm_ref')?.value ?? null, q.ref ?? null);
  const referrer = await referrerFor(await getDb(), ref);
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">Plumbers Mate</h1>
      <p className="text-slate-600">{intro}</p>
      <ul className="list-disc pl-6 space-y-1">
        {links.map((l) => (
          <li key={l.href}><Link className="underline" href={l.href}>{l.label}</Link></li>
        ))}
      </ul>
      {referrer && (
        <section data-testid="try-form" className="space-y-3 rounded-xl border-2 border-slate-200 p-4">
          <RefCookie slug={referrer.slug} />
          <h2 className="text-xl font-bold">Try Plumbers Mate</h2>
          {q.thanks ? (
            <p role="status" className="rounded bg-green-50 p-3 font-semibold text-green-800">Thanks – Matt will be in touch.</p>
          ) : (
            <form action={tryPlumbersMateAction} className="space-y-3">
              {q.error && <p role="alert" className="rounded bg-red-50 p-2 font-semibold text-red-800">{q.error}</p>}
              <input type="hidden" name="ref" value={referrer.slug} />
              <input type="hidden" name="src" value={asSource(q.src)} />
              <label className="block font-semibold">Your name<input name="name" required autoComplete="name" className={box} /></label>
              <label className="block font-semibold">Your mobile<input name="phone" type="tel" required autoComplete="tel" className={box} /></label>
              <label className="block font-semibold">Your trade
                <select name="trade" className={box}>{TRADES.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="block font-semibold">Area postcode (if you like)<input name="postcode" autoComplete="postal-code" className={box} /></label>
              <p className="text-slate-700">How did you hear? <strong>{referrer.businessName}’s job link</strong></p>
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              <p className="text-sm text-slate-600">{CONSENT_COPY}</p>
              <button className="min-h-12 w-full rounded-xl bg-slate-900 text-lg font-bold text-white">Try Plumbers Mate</button>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
