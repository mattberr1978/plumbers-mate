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
        <h1 className="font-cond text-[38px] leading-none font-bold">Your enquiries</h1>
        <p className="mt-2 text-dim">Demo – tap to open an inbox. (The live version logs in with a code texted to the engineer’s mobile.)</p>
      </div>
      <div className="space-y-3">
        {engs.map((e) => (
          <form key={e.id} action={demoLoginAction.bind(null, e.id)}>
            <button className="min-h-14 w-full rounded-[14px] bg-van px-4 text-[19px] font-bold text-white">Open {e.name}’s inbox</button>
          </form>
        ))}
      </div>
    </main>
  );
}
