import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { JOB_LABELS } from '@/domain/jobs';
import { travelBand } from '@/domain/travel';
import { conversionNote } from '@/domain/bigjob';
import { HEARD_ABOUT_LABELS } from '@/domain/heard-about';
import { installCylinderNote, type InstallAnswersLike } from '@/domain/install-summary';
import { photoLabel } from '@/domain/boiler-photos';
import { isFeatureOn } from '@/server/features';
import { seenBefore } from '@/server/repeat';
import { seenBeforeNote } from '@/domain/repeat';
import { getEnquiry } from '@/server/enquiries';
import { enquiryFault } from '@/server/inbox';
import { FAULT_FOOTER } from '@/domain/fault-codes';
import { activeBooking, bookingText } from '@/server/bookings';
import { requireEngineer } from '@/server/session';
import { FlagBadges, PIPE_BG, pipeTone, travelText, whenLabel } from '@/components/inbox/bits';
import { UndoBar } from '@/components/inbox/undo-bar';
import { cancelBookingAction, declineAction, doneAction, outcomeAction, reopenAction, snoozeAction } from '../actions';
import { customerForEnquiry } from '@/server/customers';
import { CONTACT_LABELS } from '@/domain/new-job';
import { PhoneLink } from '@/components/phone-link';
import { gasAppText } from '@/server/gasapp';
import { canTroubleshoot } from '@/server/troubleshoot';
import { canFaultFind, faultFindForEnquiry } from '@/server/fault-finder';
import { jobNote } from '@/domain/kt';
import { startFaultFindAction } from '../fault-finder/actions';
import { OUTCOME_LABELS } from '@/domain/troubleshoot';
import CallBackButton from './call-back-button';
import { SendVia } from '@/components/inbox/send-via';
import { isOptedOut } from '@/server/enquiries';
import { listSentViaPhone } from '@/server/sent-via';
import CopyToGasApp from './copy-to-gasapp';
import TradesCard from './trades-card';
import HubCard, { type HubSearch } from './hub-card';
import { NOT_TEXTED, type NotTexted } from '@/server/guests';
import { WorksOrder } from '@/components/inbox/works-order';
import { surveysOn, worksOrderSite } from '@/server/surveys';

export const dynamic = 'force-dynamic';

const ANSWER_LABELS: Record<string, string> = {
  propertyType: 'Property', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', boilerType: 'Current boiler', boilerLocation: 'Boiler location', timescale: 'Timescale',
};

export default async function EnquiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ undo?: string; guest?: string; who?: string; guestError?: string } & HubSearch> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { undo, guest: guestNotice, who: guestWho, guestError } = sp;
  const eng = await requireEngineer();
  const db = await getDb();
  const e = await getEnquiry(db, eng.id, id);
  if (!e) notFound();

  let simulatedRecording: string | null = null;
  if (e.recordingKey) {
    const f = await getProviders(db).files.get(e.recordingKey);
    if (f?.contentType === 'text/plain') simulatedRecording = new TextDecoder().decode(f.data);
  }
  const answers = (e.installAnswers ?? null) as Record<string, string | number> | null;
  const bigJobsOn = isFeatureOn(eng, 'bigJobAlert');
  const phoneAppsOn = isFeatureOn(eng, 'phoneApps');
  const optedOut = phoneAppsOn && e.customerPhone ? await isOptedOut(db, eng.id, e.customerPhone) : false;
  const sentViaPhone = phoneAppsOn ? await listSentViaPhone(db, eng.id, e.id) : [];
  const flags = bigJobsOn ? e.flags : e.flags.filter((f) => f !== 'big_job');
  const conversion = bigJobsOn ? (e.transcript ? conversionNote(e.transcript) : null) ?? (answers ? installCylinderNote(answers as unknown as InstallAnswersLike) : null) : null;
  const heardAboutLabel = isFeatureOn(eng, 'heardAbout') && e.heardAbout ? HEARD_ABOUT_LABELS[e.heardAbout] : null;
  const bookItOn = isFeatureOn(eng, 'bookIt');
  const booking = bookItOn ? await activeBooking(db, eng.id, e.id) : null;
  const repeat = isFeatureOn(eng, 'repeatCustomer') ? (await seenBefore(db, eng.id, [e])).get(e.id) ?? null : null;
  const closed = e.status === 'done' || e.status === 'declined';
  const paperworkOn = isFeatureOn(eng, 'paperwork');
  const savedCustomer = paperworkOn ? await customerForEnquiry(db, eng.id, e.id) : null;

  const fault = enquiryFault(eng, e);
  const worksOrder = surveysOn(eng) && (e.orderRef || e.works.length || e.materials.length);
  const site = worksOrder && savedCustomer ? await worksOrderSite(db, eng.id, savedCustomer.id, e) : null;
  const troubleshoot = canTroubleshoot(eng, e) && !closed;
  const tsOutcome = isFeatureOn(eng, 'remoteFix') ? e.troubleshoot?.outcome ?? null : null;
  const faultFinderOn = canFaultFind(eng);
  const ff = faultFinderOn ? await faultFindForEnquiry(db, eng, e.id) : null;

  const band = travelBand(e.travelMinutes, eng.settings);
  const away = travelText(band, e.travelMinutes);
  const tone = pipeTone(e.flags, e.urgency);
  const who = e.customerName ?? (e.phoneKind === 'withheld' ? 'Withheld number' : 'No name given');
  const place = [e.address, e.postcode ?? 'Postcode not given'].filter(Boolean).join(', ') + (e.areaName && !e.address ? ` ${e.areaName}` : '');
  const showBook = bookItOn && !booking && !closed;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-[250px]">
      <header className="bg-van px-[18px] pt-3 pb-3.5 text-white">
        <Link href="/inbox" className="inline-flex min-h-8 items-center text-[15px] text-van-mute" aria-label="Back to inbox">‹ Inbox</Link>
      </header>
      <div aria-hidden className={`h-2.5 ${tone === 'none' ? 'bg-steel' : PIPE_BG[tone]}`} />

      <section className="px-[18px] pt-[18px]">
        <p className="text-[15px] font-bold text-dim">{e.jobType ? JOB_LABELS[e.jobType] : 'Enquiry'}</p>
        <h1 className="mt-0.5 font-cond text-[38px] leading-none font-bold">{who}</h1>
        <p className="mt-1.5 text-base text-van-2">{place}{away && <span> – {away}</span>}</p>

        {booking && (
          <div className="mt-4 rounded-[16px] border-2 border-go bg-white p-3.5" data-testid="booking-box">
            <p className="font-cond text-[24px] leading-tight font-bold text-go">Booked: {bookingText(booking)}</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <Link href={`/inbox/${e.id}/book`} className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel font-bold">Change</Link>
              <form action={cancelBookingAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold text-alarm">Cancel</button></form>
            </div>
          </div>
        )}
        {undo === 'done' && e.status === 'done' && <div className="mt-4"><UndoBar message="Marked as done." undo={reopenAction.bind(null, e.id)} /></div>}
        {closed && <p className="mt-4 rounded-[12px] bg-white px-3.5 py-2.5 font-bold">{e.status === 'done' ? 'Done' : 'Not for me'}{e.outcome === 'won' ? ' – got the job' : e.outcome === 'lost' ? ' – didn’t get it' : ''}</p>}

        {repeat && (
          <Link href={`/inbox/${repeat.lastId}`} className="mt-3 flex min-h-12 items-center rounded-[12px] border-l-4 border-ochre bg-white px-3.5 py-2 font-bold text-ochre-ink" data-testid="seen-before">{seenBeforeNote(repeat)} ›</Link>
        )}
        {e.summary && <p className="mt-4 text-[22px] leading-[1.3] font-bold">{e.summary}</p>}
        {flags.length > 0 && <div className="mt-2.5"><FlagBadges flags={flags} large /></div>}
        {e.flags.includes('gas_smell') && <p className="mt-3 rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">They mentioned a gas smell – check they’ve rung 0800 111 999.</p>}
        {fault && (
          <div className="mt-3 rounded-[12px] border-l-4 border-van bg-white px-3.5 py-2.5" data-testid="fault-box">
            <details>
              <summary className="cursor-pointer text-[15.5px] font-bold text-van" data-testid="fault-line">{fault.line}</summary>
              {fault.match.entry && (
                <div className="mt-2 text-[15px] text-van-2">
                  <p className="font-bold">Code {fault.match.code}: {fault.match.entry.meaning}</p>
                  <p className="mt-1">Likely causes:</p>
                  <ul className="ml-5 list-disc">{fault.match.entry.likely.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              )}
              {fault.match.families && <p className="mt-2 text-sm text-dim">For {fault.match.make} {fault.match.families}.</p>}
              {fault.match.source && <a href={fault.match.source} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center font-bold text-van underline">{fault.match.make} manuals and help ›</a>}
              <p className="mt-1 text-sm text-dim">{FAULT_FOOTER}</p>
            </details>
            <div className="mt-2.5"><CopyToGasApp text={fault.copy} label="Copy make, model and code" app="your manuals app" /></div>
          </div>
        )}
        {worksOrder && <WorksOrder eng={eng} e={e} site={site} />}
        {tsOutcome && (
          <Link href={`/inbox/${e.id}/troubleshoot`} className="mt-3 block rounded-[12px] border-l-4 border-van bg-white px-3.5 py-2.5" data-testid="ts-summary">
            <span className="font-bold">Troubleshoot: {OUTCOME_LABELS[tsOutcome.kind]}</span>{tsOutcome.note && <span> – {tsOutcome.note}</span>}
            {tsOutcome.kind === 'unsafe' && <span className="block font-bold text-alarm">Take a warning notice to the visit.</span>}
            {tsOutcome.ruledOut.length > 0 && <span className="block text-[15px] text-van-2">Ruled out: {tsOutcome.ruledOut.join(' · ')}</span>}
          </Link>
        )}
        {troubleshoot && !tsOutcome && (
          <Link href={`/inbox/${e.id}/troubleshoot`} className="mt-3 flex min-h-[52px] items-center justify-center rounded-[14px] border-2 border-van bg-white text-[18px] font-bold text-van" data-testid="troubleshoot">
            {e.troubleshoot?.answers.length ? 'Carry on troubleshooting' : 'Troubleshoot'}
          </Link>
        )}
        {ff && ff.status !== 'open' && (
          <Link href={`/inbox/fault-finder/${ff.id}`} className="mt-3 block rounded-[12px] border-l-4 border-van bg-white px-3.5 py-2.5" data-testid="ff-summary">
            <span className="font-bold">{ff.status === 'unsafe' ? 'Fault finder: unsafe – made safe' : `Fault finder: ${ff.confirmedCause}`}</span>
            <span className="block whitespace-pre-line text-[15px] text-van-2">{jobNote(ff.state, ff.makeModel)}</span>
          </Link>
        )}
        {faultFinderOn && (!ff || ff.status === 'open') && (
          <form action={startFaultFindAction.bind(null, e.id)}>
            <button className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-[14px] border-2 border-van bg-white text-[18px] font-bold text-van" data-testid="fault-finder">
              {ff ? 'Carry on fault finding' : 'Fault finder'}
            </button>
          </form>
        )}
        {conversion && <p className="mt-3 border-l-4 border-ochre py-1 pl-3 text-[15.5px] text-ochre-ink">{conversion}</p>}

        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 text-[15.5px]">
          <dt className="text-dim">Got in touch</dt><dd>{whenLabel(e.createdAt)}, {e.source === 'manual' ? `added by you${e.contactVia ? ` (${CONTACT_LABELS[e.contactVia]})` : ''}` : `via ${e.source.replace('_', ' ')}`}</dd>
          {e.customerPhone && <><dt className="text-dim">Phone</dt><dd>{paperworkOn ? <PhoneLink phone={e.customerPhone} /> : e.customerPhone} <span className="text-dim">({e.phoneKind})</span></dd></>}
          {heardAboutLabel && <><dt className="text-dim">Heard about us</dt><dd>{heardAboutLabel}</dd></>}
          {e.boilerMake && <><dt className="text-dim">Boiler</dt><dd>{e.boilerMake}</dd></>}
        </dl>
        {phoneAppsOn && (
          <section className="mt-4 rounded-[12px] bg-white p-3.5" data-testid="phone-apps">
            <h2 className="mb-2 text-sm font-bold text-dim">Contact from my phone</h2>
            <SendVia kind="reply" phone={e.customerPhone} phoneKind={e.phoneKind} email={null} subject={`${eng.businessName}`}
              body={`Hi${e.customerName ? ` ${e.customerName.split(' ')[0]}` : ''}, it’s ${eng.businessName} – thanks for getting in touch. `}
              optedOut={optedOut} enquiryId={e.id} />
            {sentViaPhone.length > 0 && (
              <ul className="mt-3 space-y-1 text-[15px]" data-testid="sent-via-list">
                {sentViaPhone.map((m) => <li key={m.id}>{m.body} <span className="text-dim">– not tracked</span></li>)}
              </ul>
            )}
          </section>
        )}
        {paperworkOn && (savedCustomer ? (
          <Link href={`/inbox/customers/${savedCustomer.id}`} className="mt-4 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel font-bold" data-testid="saved-customer">Customer: {savedCustomer.name} ›</Link>
        ) : (
          <Link href={`/inbox/customers/new?enquiry=${e.id}`} className="mt-4 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel font-bold">Save as customer</Link>
        ))}

        {e.recordingKey && (simulatedRecording !== null ? (
          <div className="mt-4 rounded-[12px] bg-white px-3.5 py-3 text-[15px]"><b className="mb-1 block text-sm text-dim">Voicemail (simulated)</b>{simulatedRecording}</div>
        ) : (
          <audio controls src={`/api/files/${e.recordingKey}`} className="mt-4 w-full" />
        ))}
        {e.transcript && (
          <div className="mt-4 rounded-[12px] bg-white px-3.5 py-3">
            <h2 className="mb-1 text-sm font-bold text-dim">What they said</h2>
            <p className="whitespace-pre-wrap text-[15px] leading-[1.45] text-van-2">{e.transcript}</p>
          </div>
        )}
        {answers && (
          <div className="mt-4 rounded-[12px] bg-white px-3.5 py-3">
            <h2 className="mb-1 text-sm font-bold text-dim">Boiler details</h2>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[15px]">
              {Object.entries(answers).map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-dim">{ANSWER_LABELS[k] ?? k}</dt><dd>{String(v).replace(/_/g, ' ')}</dd></div>
              ))}
            </dl>
          </div>
        )}
        {e.photoKeys.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {e.photoKeys.map((k) => {
              const label = isFeatureOn(eng, 'boilerPhotos') ? photoLabel(k) : null;
              return (
                <a key={k} href={`/api/files/${k}`} target="_blank">
                  <img src={`/api/files/${k}`} alt="Customer photo" className="aspect-square w-full rounded-[10px] object-cover" />
                  {label && <span className="mt-1 block text-center text-sm font-bold text-dim">{label}</span>}
                </a>
              );
            })}
          </div>
        )}
        {isFeatureOn(eng, 'jobGuests') && (
          <TradesCard db={db} eng={eng} e={e} error={guestError} notice={guestNotice === 'texted' ? `Added – ${guestWho ?? 'they'} got a text with the link.` : guestNotice === 'removed' ? 'Removed – their link no longer works.' : guestNotice === 'posted' ? 'Sent to the trades.' : guestNotice && guestNotice in NOT_TEXTED ? `Added. ${NOT_TEXTED[guestNotice as NotTexted]}` : undefined} />
        )}
        {(isFeatureOn(eng, 'jobTasks') || isFeatureOn(eng, 'jobViewers')) && <HubCard db={db} eng={eng} e={e} search={sp} />}
        {isFeatureOn(eng, 'copyToGasApp') && (
          <div className="mt-4"><CopyToGasApp text={gasAppText({ ...e, booked: booking ? bookingText(booking) : null })} /></div>
        )}
        {closed && e.status === 'done' && !e.outcome && (
          <div className="mt-4 rounded-[12px] bg-white px-3.5 py-3">
            <p className="font-bold">Did you get the job? <span className="font-normal text-dim">(optional)</span></p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <form action={outcomeAction.bind(null, e.id, 'won')}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Yes</button></form>
              <form action={outcomeAction.bind(null, e.id, 'lost')}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">No</button></form>
            </div>
          </div>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-steel bg-white" data-testid="action-dock">
        <div className="mx-auto max-w-lg space-y-2.5 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),18px)]">
          <CallBackButton id={e.id} disabled={!e.customerPhone} who={e.customerName ?? e.customerPhone ?? 'them'} />
          {showBook && (
            <Link href={`/inbox/${e.id}/book`} className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van text-[19px] font-bold text-white">Book it</Link>
          )}
          {closed ? (
            <form action={reopenAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Put back in my list</button></form>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <form action={doneAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel text-base font-bold">Done</button></form>
              <form action={snoozeAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel text-base font-bold">Later</button></form>
              <form action={declineAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel text-base font-bold">Not for me</button></form>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
