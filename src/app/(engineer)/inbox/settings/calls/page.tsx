import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { DIVERTS, dialLink, divertOff, divertOn, isIphone } from '@/domain/divert';
import { isDemo } from '@/server/demo';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { FoldRow, Group, primaryBtn } from '@/components/ui/grouped';
import { divertAction } from './actions';
import { CopyCode } from './copy-code';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My calls' };

function Codes({ list, iphone }: { list: { title: string; code: string }[]; iphone: boolean }) {
  return (
    <div className="divide-y divide-hairline">
      {list.map(({ title, code }) => iphone ? <CopyCode key={code} title={title} code={code} /> : (
        <a key={code} href={dialLink(code)} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 active:bg-enamel">
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] leading-snug font-semibold text-van">{title}</span>
            <span className="block text-[15px] leading-snug text-dim">{code}</span>
          </span>
          <span className="shrink-0 text-[17px] font-semibold text-cold-ink">Dial</span>
        </a>
      ))}
    </div>
  );
}

/** Never shown in the demo: these codes really change the phone they're dialled on, and the demo's number isn't real. */
export default async function CallsPage() {
  const eng = await requireEngineer();
  if (isDemo()) notFound();
  const on = !!eng.settings.divertCalls;
  const iphone = isIphone((await headers()).get('user-agent'));
  const how = iphone ? 'Tap one to copy it. Open Phone, then Keypad, press and hold where the number goes, Paste, and press call. Do all three.' : 'Tap each one, then press call. Do all three.';
  const offCodes = DIVERTS.map((d) => ({ title: d.when, code: divertOff(d.code) }));
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="My calls" back={moreHub(eng)} />
      {!on ? (
        <>
          <Group title="Send calls you miss to Plumbers Mate">
            <p className="px-4 py-3 text-[17px]">Customers ring your mobile as they always have. If you can’t answer, we take a message and text them back.</p>
          </Group>
          <form action={divertAction.bind(null, true)} className="mx-4 mt-6"><button className={primaryBtn}>Turn it on</button></form>
          <Group><FoldRow title="Codes to turn it off"><Codes list={offCodes} iphone={iphone} /></FoldRow></Group>
        </>
      ) : (
        <>
          <p role="status" className="mx-4 mt-4 rounded-[12px] bg-[#e4f1ea] p-4 font-semibold text-go">On ✓ Your phone needs these three codes too.</p>
          <Group title="Send calls here when" testId="divert-codes" footer={how}>
            <Codes list={DIVERTS.map((d) => ({ title: d.when, code: divertOn(d.code, eng.businessNumber) }))} iphone={iphone} />
          </Group>
          <Group footer="Your network may count these calls against your minutes.">
            <p className="px-4 py-3 text-[17px]"><b className="block">Check it works</b>Ring your mobile from another phone and don’t answer. You should hear your Plumbers Mate greeting.</p>
          </Group>
          <Group>
            <FoldRow title="Turn it off" testId="divert-off">
              <p className="px-4 pt-3 text-[17px]"><b>1.</b> Stop your phone sending calls. {iphone ? 'Copy and paste each one, then press call.' : 'Tap each one, then press call.'}</p>
              <Codes list={offCodes} iphone={iphone} />
              <p className="px-4 pt-3 text-[17px]"><b>2.</b> On O2, <a href="tel:1750" className="font-semibold text-cold-ink underline">ring 1750</a> to get your old voicemail back.</p>
              <form action={divertAction.bind(null, false)} className="px-4 py-2"><button className="min-h-11 text-[17px] font-semibold text-alarm"><span className="text-van">3.</span> Turn it off here</button></form>
            </FoldRow>
          </Group>
        </>
      )}
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
