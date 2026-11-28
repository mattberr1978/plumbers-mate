import Link from 'next/link';

export default function Home() {
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">Plumbers Mate</h1>
      <p className="text-slate-600">Never miss a job. Demo mode.</p>
      <ul className="list-disc pl-6 space-y-1">
        <li><Link className="underline" href="/site/gary-gas">Gary Gas website</Link></li>
        <li><Link className="underline" href="/login">Engineer login</Link></li>
        <li><Link className="underline" href="/admin/sim">Phone simulator (admin)</Link></li>
        <li><Link className="underline" href="/admin/metrics">Pilot metrics (admin)</Link></li>
      </ul>
    </main>
  );
}
