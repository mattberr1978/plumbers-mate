import { getDb } from '@/db/client';
import { engineers } from '@/db/schema';
import { isDemo } from '@/server/demo';
import CodeLogin from './code-login';
import { demoLoginAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Log in' };

export default async function LoginPage() {
  if (!isDemo()) return <CodeLogin />;
  const engs = await (await getDb()).select({ id: engineers.id, name: engineers.businessName }).from(engineers).orderBy(engineers.createdAt);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Your enquiries</h1>
        <p className="text-slate-600">Demo – tap to open an inbox. (The live version logs in with a code texted to the engineer’s mobile.)</p>
      </div>
      <div className="space-y-3">
        {engs.map((e) => (
          <form key={e.id} action={demoLoginAction.bind(null, e.id)}>
            <button className="min-h-14 w-full rounded-xl bg-slate-900 px-4 text-lg font-semibold text-white">Open {e.name}’s inbox</button>
          </form>
        ))}
      </div>
    </main>
  );
}
