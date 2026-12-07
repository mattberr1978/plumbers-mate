import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, messages, type Engineer, type Enquiry } from '@/db/schema';
import type { Clock } from '@/domain/time';
import type { Flag } from '@/providers/types';
import type { Providers } from '@/providers';
import {
  ANSWERS, ANSWER_LABELS, FIXED_TEXT, NODES, STEPS, gatePassed, isEnd, ruledOut, safetyMark, startStepFor, walk,
  type Answer, type NodeId, type Outcome, type StepId, type TroubleshootLog, type Walk,
} from '@/domain/troubleshoot';
import { isFeatureOn } from './features';
import { getEnquiry, sendCustomerSms } from './enquiries';
import { enquiryFault } from './inbox';

export class TroubleshootError extends Error {}

const OUTCOMES: Outcome[] = ['fixed', 'visit', 'unsafe'];
const MAX_TEXT = 640;

/** A Troubleshoot button only on breakdown / no-heat enquiries, and only with the remoteFix feature on. */
export function canTroubleshoot(eng: Engineer, e: Enquiry): boolean {
  if (!isFeatureOn(eng, 'remoteFix')) return false;
  return e.jobType === 'no_heat' || e.flags.includes('no_heat') || !!enquiryFault(eng, e)?.noHeat;
}

export interface TimelineItem { at: string; who: 'gary' | 'customer' | 'answer'; text: string }

export interface TroubleshootView {
  enquiry: Enquiry;
  log: TroubleshootLog;
  walk: Walk;
  start: StepId;
  timeline: TimelineItem[];
}

const emptyLog = (clock?: Clock): TroubleshootLog => ({ startedAt: (clock?.now() ?? new Date()).toISOString(), answers: [], outcome: null });

/** Where the checks begin: a G5 fault code (when that feature is on) can jump to the right branch. */
function startFor(eng: Engineer, e: Enquiry): StepId {
  return startStepFor(enquiryFault(eng, e)?.match.entry ?? null);
}

async function load(db: Db, eng: Engineer, id: string): Promise<Enquiry> {
  if (!isFeatureOn(eng, 'remoteFix')) throw new TroubleshootError('Troubleshooting is switched off');
  const e = await getEnquiry(db, eng.id, id);
  if (!e) throw new TroubleshootError('Enquiry not found');
  return e;
}

async function save(db: Db, eng: Engineer, id: string, values: Partial<typeof enquiries.$inferInsert>) {
  await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ ...values, updatedAt: new Date() }).where(eq(enquiries.id, id)));
}

/** The guide for this enquiry, with everything said and sent since it started. Null while the feature is off. */
export async function getTroubleshoot(db: Db, eng: Engineer, id: string): Promise<TroubleshootView | null> {
  if (!isFeatureOn(eng, 'remoteFix')) return null;
  const e = await getEnquiry(db, eng.id, id);
  if (!e) return null;
  const log = e.troubleshoot ?? emptyLog();
  const start = startFor(eng, e);
  const w = walk(log.answers, start);
  const texts = e.troubleshoot
    ? await withTenant(db, eng.id, (tx) =>
        tx.select().from(messages)
          .where(and(eq(messages.enquiryId, e.id), inArray(messages.kind, ['troubleshoot', 'customer_reply']), gte(messages.createdAt, new Date(log.startedAt))))
          .orderBy(asc(messages.createdAt)),
      )
    : [];
  const timeline: TimelineItem[] = [
    ...w.path.map((a) => ({ at: a.at, who: 'answer' as const, text: `${STEPS[a.step].question} – ${ANSWER_LABELS[a.answer]}` })),
    ...texts.map((m) => ({ at: m.createdAt.toISOString(), who: m.direction === 'out' ? ('gary' as const) : ('customer' as const), text: m.body })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return { enquiry: e, log, walk: w, start, timeline };
}

/** Record an answer. Only the step the guide is on can be answered, so the safety gate can't be skipped. */
export async function answerStep(db: Db, eng: Engineer, id: string, step: StepId, answer: Answer, clock: Clock) {
  const e = await load(db, eng, id);
  if (!ANSWERS.includes(answer)) throw new TroubleshootError('Unknown answer');
  const log = e.troubleshoot ?? emptyLog(clock);
  if (log.outcome) throw new TroubleshootError('This troubleshoot is finished – start again to change it');
  const w = walk(log.answers, startFor(eng, e));
  if (isEnd(w.node) || w.node.id !== step) throw new TroubleshootError('That isn’t the current question');
  const answers = [...w.path, { step, answer, at: clock.now().toISOString() }];

  // Safety answers mark the enquiry: gas → gas job (red), CO → red, vulnerable → priority. They stay marked even after Back.
  const mark = safetyMark({ step, answer });
  const flags = new Set<Flag>(e.flags);
  let urgency = e.urgency;
  if (mark === 'gas') { flags.add('gas_smell'); urgency = 1; }
  if (mark === 'co') urgency = 1;
  if (mark === 'vulnerable') flags.add('vulnerable');
  await save(db, eng, id, { troubleshoot: { ...log, answers }, flags: [...flags], urgency });
}

export async function backStep(db: Db, eng: Engineer, id: string) {
  const e = await load(db, eng, id);
  const log = e.troubleshoot;
  if (!log || log.outcome) return;
  const w = walk(log.answers, startFor(eng, e));
  await save(db, eng, id, { troubleshoot: { ...log, answers: w.path.slice(0, -1) } });
}

export async function restartTroubleshoot(db: Db, eng: Engineer, id: string, clock?: Clock) {
  await load(db, eng, id);
  await save(db, eng, id, { troubleshoot: emptyLog(clock) });
}

/**
 * Text the customer the (edited) text for a step the guide has reached. From the business number,
 * only to mobiles that haven't opted out (sendCustomerSms). Returns false when nothing was sent.
 */
export async function sendStepText(db: Db, p: Providers, eng: Engineer, id: string, node: NodeId, body: string): Promise<boolean> {
  const e = await load(db, eng, id);
  if (!Object.prototype.hasOwnProperty.call(NODES, node) || !NODES[node].text) throw new TroubleshootError('No text for that step');
  const log = e.troubleshoot ?? emptyLog();
  const w = walk(log.answers, startFor(eng, e));
  const reached = w.node.id === node || w.path.some((a) => a.step === node);
  if (!reached) throw new TroubleshootError('That step hasn’t been reached yet');
  const text = body.trim().slice(0, MAX_TEXT);
  if (!text) throw new TroubleshootError('The text is empty');
  if (!e.troubleshoot) await save(db, eng, id, { troubleshoot: log });
  return sendCustomerSms(db, p, eng, e, 'troubleshoot', text);
}

/**
 * Finish: Fixed by phone (customer gets "Glad that's sorted"), Visit needed (what was ruled out goes with it),
 * or Unsafe – switched off (warning note). Allowed once the gate is answered, or straight after a safety stop.
 */
export async function finishTroubleshoot(db: Db, p: Providers, eng: Engineer, id: string, kind: Outcome, note: string | null, clock: Clock) {
  const e = await load(db, eng, id);
  if (!OUTCOMES.includes(kind)) throw new TroubleshootError('Unknown outcome');
  const log = e.troubleshoot ?? emptyLog(clock);
  if (log.outcome) throw new TroubleshootError('Already finished');
  const w = walk(log.answers, startFor(eng, e));
  if (!gatePassed(w) && !isEnd(w.node)) throw new TroubleshootError('Answer the safety questions first');
  if (kind === 'fixed' && isEnd(w.node) && w.node.emergency) throw new TroubleshootError('A gas or CO stop can’t be fixed by phone');
  const outcome = { kind, note: note?.trim().slice(0, 500) || null, ruledOut: ruledOut(w.path), at: clock.now().toISOString() };
  await save(db, eng, id, { troubleshoot: { ...log, answers: w.path, outcome } });
  if (kind === 'fixed') {
    const first = e.customerName?.trim().split(/\s+/)[0];
    const owner = eng.branding.ownerFirstName || eng.businessName;
    await sendCustomerSms(db, p, eng, e, 'troubleshoot', `Hi${first ? ` ${first}` : ''}, it’s ${owner}. ${FIXED_TEXT}`);
  }
}
