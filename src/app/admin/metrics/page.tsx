import { getDb } from '@/db/client';
import { engineers } from '@/db/schema';
import { JOB_LABELS } from '@/domain/jobs';
import { HEARD_ABOUT } from '@/domain/heard-about';
import { isFeatureOn } from '@/server/features';
import { missedCallStats, weeklyMetrics } from '@/server/metrics';

export const dynamic = 'force-dynamic';

const SOURCE_LABELS: Record<string, string> = { call: 'Voicemail', missed_call: 'Missed call', web_form: 'Website', sms: 'Text', manual: 'Added by hand (not a missed call)', whatsapp: 'WhatsApp (simulator)' };

export default async function MetricsPage() {
  const db = await getDb();
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  const engs = await db.select().from(engineers).orderBy(engineers.createdAt);
  const data = await Promise.all(engs.map(async (e) => ({ eng: e, m: await weeklyMetrics(db, e.id, from, to), mc: await missedCallStats(db, e.id, from, to) })));
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <h1 className="text-2xl font-bold">Pilot metrics – last 7 days</h1>
      {data.map(({ eng, m, mc }) => {
        const total = Object.values(m.bySource).reduce((a, b) => a + b, 0);
        const rows: [string, string | number][] = [
          ['Enquiries', total],
          ...Object.entries(m.bySource).map(([k, v]) => [`  from ${SOURCE_LABELS[k] ?? k}`, v] as [string, number]),
          ...Object.entries(m.byJobType).map(([k, v]) => [`  ${k in JOB_LABELS ? JOB_LABELS[k as keyof typeof JOB_LABELS] : 'Job not given'}`, v] as [string, number]),
          ...(isFeatureOn(eng, 'heardAbout') ? HEARD_ABOUT.filter((h) => m.byHeardAbout[h.value]).map((h) => [`  heard via ${h.label}`, m.byHeardAbout[h.value]] as [string, number]) : []),
          ['Calls answered live', m.callsLive],
          ['Calls captured (voicemail)', m.callsCaptured],
          ['Real missed calls (not the simulator)', mc.missed],
          ['  got a text back', mc.textedBack],
          ['  became enquiries', mc.enquiries],
          ['  new boilers', mc.newBoilers],
          ['  average minutes to call back', mc.avgCallbackMinutes === null ? '–' : `${mc.avgCallbackMinutes} min`],
          ['Median time to call back', m.medianMinutesToCallback === null ? '–' : `${m.medianMinutesToCallback} min`],
          ['Jobs won', m.won],
          ['Boiler install enquiries', m.installs],
          ['Declined – too far', m.declinedOutsideArea],
        ];
        return (
          <section key={eng.id}>
            <h2 className="text-xl font-semibold">{eng.businessName}</h2>
            <table className="mt-2 w-full max-w-md text-sm">
              <tbody>
                {rows.map(([label, v]) => (
                  <tr key={label} className="border-b">
                    <th scope="row" className="whitespace-pre py-1.5 text-left font-normal text-slate-600">{label}</th>
                    <td className="py-1.5 text-right font-semibold">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}
