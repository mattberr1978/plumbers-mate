import Link from 'next/link';
import { homeLinks } from '@/server/home';

// Decided when the page is asked for, so the live copy never shows the demo links.
export const dynamic = 'force-dynamic';

export default function Home() {
  const { intro, links } = homeLinks();
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">Plumbers Mate</h1>
      <p className="text-slate-600">{intro}</p>
      <ul className="list-disc pl-6 space-y-1">
        {links.map((l) => (
          <li key={l.href}><Link className="underline" href={l.href}>{l.label}</Link></li>
        ))}
      </ul>
    </main>
  );
}
