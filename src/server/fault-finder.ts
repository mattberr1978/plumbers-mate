import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { faultFinds, type Customer, type Engineer, type Enquiry, type FaultFind } from '@/db/schema';
import type { Clock } from '@/domain/time';
import {
  CHANGE_IDS, FACT_IDS, SAFETY, YES_NO, blankState, currentSafety, factQuestion, foundText, isUnsafe, jobNote,
  makeModelKey, nextQuestion, parseParts, rank, recordDefects, stageOf, stepBack, suggestStatement,
  type ChangeId, type FactId, type FactQuestion, type FaultFindState, type Ranked, type SafetyId, type Stage, type TestResult, type YesNo,
} from '@/domain/kt';
import { ruledOut as z1RuledOut } from '@/domain/troubleshoot';
import type { Providers } from '@/providers';
import type { AdvisorInput } from '@/providers/advisor';
import { isFeatureOn } from './features';
import { getEnquiry, sendCustomerSms } from './enquiries';
import { enquiryFault } from './inbox';
import { customerForEnquiry, listProperties } from './customers';

export class FaultFinderError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 480;

export const canFaultFind = (eng: Engineer) => isFeatureOn(eng, 'faultFinder');
const mustBeOn = (eng: Engineer) => { if (!canFaultFind(eng)) throw new FaultFinderError('The fault finder is switched off'); };

/** Make and model from what we know: the fault code's model (G5), else the make the reader heard. */
function knownMakeModel(eng: Engineer, e: Enquiry | null): { makeModel: string | null; code: string | null; meaning: string | null } {
  if (!e) return { makeModel: null, code: null, meaning: null };
  const f = enquiryFault(eng, e);
  const makeModel = [f?.match.make ?? e.boilerMake, f?.match.model].filter(Boolean).join(' ') || null;
  return { makeModel, code: f?.match.code ?? null, meaning: f?.match.entry?.meaning ?? null };
}

/** Start (or carry on with) the fault finder for a job, or on its own for a job not in the app. */
export async function startFaultFind(db: Db, eng: Engineer, input: { enquiryId?: string | null }, clock: Clock): Promise<FaultFind> {
  mustBeOn(eng);
  let e: Enquiry | null = null;
  if (input.enquiryId) {
    e = UUID.test(input.enquiryId) ? await getEnquiry(db, eng.id, input.enquiryId) : null;
    if (!e) throw new FaultFinderError('Job not found');
    const open = await withTenant(db, eng.id, (tx) => tx.select().from(faultFinds)
      .where(and(eq(faultFinds.enquiryId, e!.id), eq(faultFinds.status, 'open'))).orderBy(desc(faultFinds.createdAt)).limit(1));
    if (open[0]) return open[0];
  }
  const k = knownMakeModel(eng, e);
  const now = clock.now();
  const [row] = await withTenant(db, eng.id, (tx) => tx.insert(faultFinds).values({
    engineerId: eng.id, enquiryId: e?.id ?? null, makeModel: k.makeModel, makeModelKey: makeModelKey(k.makeModel) || null, faultCode: k.code,
    state: blankState(), createdAt: now, updatedAt: now,
  }).returning());
  return row;
}

/** The latest fault find on a job (for the note on the enquiry page). Null while the feature is off. */
export async function faultFindForEnquiry(db: Db, eng: Engineer, enquiryId: string): Promise<FaultFind | null> {
  if (!canFaultFind(eng)) return null;
  const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(faultFinds).where(eq(faultFinds.enquiryId, enquiryId)).orderBy(desc(faultFinds.createdAt)).limit(1));
  return row ?? null;
}

/** Gary's confirmed fixes on this make and model, most often first. */
export async function fixHistory(db: Db, engId: string, key: string | null, exceptId?: string): Promise<{ causeId: string; cause: string; times: number }[]> {
  if (!key) return [];
  const rows = await withTenant(db, engId, (tx) => tx.select({ id: faultFinds.id, causeId: faultFinds.confirmedCauseId, cause: faultFinds.confirmedCause }).from(faultFinds)
    .where(and(eq(faultFinds.makeModelKey, key), isNotNull(faultFinds.confirmedCause))));
  const counts = new Map<string, { causeId: string; cause: string; times: number }>();
  for (const r of rows) {
    if (r.id === exceptId || !r.causeId || !r.cause) continue;
    const c = counts.get(r.causeId) ?? { causeId: r.causeId, cause: r.cause, times: 0 };
    c.times++; counts.set(r.causeId, c);
  }
  return [...counts.values()].sort((a, b) => b.times - a.times);
}

/** Remove the customer's name, phone number, address and postcode (and any phone number or postcode at all). */
export function scrub(text: string, secrets: (string | null | undefined)[]): string {
  let out = text;
  const words = secrets.flatMap((s) => (s ? [s, ...s.split(/[\s,]+/)] : [])).map((s) => s.trim()).filter((s) => s.length >= 3).sort((a, b) => b.length - a.length);
  for (const w of words) out = out.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '…');
  return out
    .replace(/(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g, '…')
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, '…');
}

/** What the advisor is told: the job's facts only – never names, phone numbers or addresses. */
export function advisorInput(f: Pick<FaultFind, 'makeModel' | 'faultCode'>, s: FaultFindState, ctx: { enquiry: Enquiry | null; customer: Customer | null; codeMeaning: string | null; ruledOut: string[]; history: { cause: string; times: number }[] }): AdvisorInput {
  const e = ctx.enquiry; const c = ctx.customer;
  const secrets = [e?.customerName, e?.customerPhone, e?.address, e?.postcode, c?.name, c?.firstName, c?.surname, c?.phone, c?.email, c?.billingAddress, c?.billingPostcode];
  const clean = (t: string) => scrub(t, secrets);
  return {
    makeModel: f.makeModel ? clean(f.makeModel) : null,
    faultCode: f.faultCode,
    codeMeaning: ctx.codeMeaning,
    statement: clean(s.statement ?? ''),
    facts: { ...s.facts },
    changes: [...(s.changes ?? [])],
    ruledOut: ctx.ruledOut.map(clean),
    tests: { ...s.tests },
    history: ctx.history.map((h) => ({ cause: h.cause, times: h.times })),
  };
}

export interface FaultFindView {
  find: FaultFind;
  state: FaultFindState;
  stage: Stage;
  enquiry: Enquiry | null;
  customer: Customer | null;
  safety: SafetyId | null;
  next: FactQuestion | null;
  ranked: Ranked[];
  history: { causeId: string; cause: string; times: number }[];
  /** "Last 2 times on a Greenstar 30i with EA: Blocked or frozen condensate". */
  historyLine: string | null;
  suggested: string;
  ruledOut: string[];
  note: string;
  text: string | null;
  /** Where the invoice and record buttons go (null = not possible yet). */
  invoiceHref: string | null;
  canRecord: boolean;
}

async function context(db: Db, eng: Engineer, f: FaultFind) {
  const enquiry = f.enquiryId ? await getEnquiry(db, eng.id, f.enquiryId) : null;
  const customer = enquiry ? await customerForEnquiry(db, eng.id, enquiry.id) : null;
  const k = knownMakeModel(eng, enquiry);
  const log = enquiry?.troubleshoot;
  const ruledOut = log ? log.outcome?.ruledOut ?? z1RuledOut(log.answers) : [];
  const history = await fixHistory(db, eng.id, f.makeModelKey, f.id);
  return { enquiry, customer, codeMeaning: k.meaning, ruledOut, history };
}

export async function getFaultFind(db: Db, eng: Engineer, id: string): Promise<FaultFindView | null> {
  if (!canFaultFind(eng) || !UUID.test(id)) return null;
  const [find] = await withTenant(db, eng.id, (tx) => tx.select().from(faultFinds).where(eq(faultFinds.id, id)));
  if (!find) return null;
  const s = find.state;
  const ctx = await context(db, eng, find);
  const hist = Object.fromEntries(ctx.history.map((h) => [h.causeId, h.times]));
  const ranked = rank(s.causes, s.facts, s.changes ?? [], s.tests, hist);
  const top = ctx.history[0];
  const historyLine = top && find.makeModel
    ? `Last ${top.times === 1 ? 'time' : `${top.times} times`} on a ${find.makeModel}${find.faultCode ? ` with ${find.faultCode}` : ''}: ${top.cause.charAt(0).toLowerCase()}${top.cause.slice(1)}`
    : null;
  const fixCause = s.fix ? s.causes.find((c) => c.id === s.fix!.causeId) : undefined;
  const props = ctx.customer ? await listProperties(db, eng.id, ctx.customer.id) : [];
  return {
    find, state: s, stage: stageOf(s), enquiry: ctx.enquiry, customer: ctx.customer,
    safety: currentSafety(s),
    next: stageOf(s) === 'facts' ? nextQuestion(s.causes, s.facts, s.tests) : null,
    ranked, history: ctx.history, historyLine,
    suggested: suggestStatement({ makeModel: find.makeModel, code: find.faultCode, codeMeaning: ctx.codeMeaning, summary: ctx.enquiry?.summary ?? null }),
    ruledOut: ctx.ruledOut,
    note: jobNote(s, find.makeModel),
    text: s.fix ? foundText({ found: fixCause?.found, fixed: s.fix.fixed, label: s.fix.label }) : null,
    invoiceHref: s.fix && s.fix.parts.length ? `/inbox/invoices/new?ff=${find.id}${ctx.customer ? `&customer=${ctx.customer.id}` : ''}` : null,
    canRecord: !!s.fix && props.length > 0,
  };
}

async function loadForChange(db: Db, eng: Engineer, id: string): Promise<FaultFind> {
  mustBeOn(eng);
  if (!UUID.test(id)) throw new FaultFinderError('Fault find not found');
  const [f] = await withTenant(db, eng.id, (tx) => tx.select().from(faultFinds).where(eq(faultFinds.id, id)));
  if (!f) throw new FaultFinderError('Fault find not found');
  return f;
}

async function save(db: Db, eng: Engineer, f: FaultFind, state: FaultFindState, extra: Partial<typeof faultFinds.$inferInsert> = {}) {
  const status = isUnsafe(state) ? 'unsafe' : state.fix ? 'done' : 'open';
  await withTenant(db, eng.id, (tx) => tx.update(faultFinds).set({ state, status, updatedAt: new Date(), ...extra }).where(eq(faultFinds.id, f.id)));
}

/** Fetch the causes from the advisor (rules, or AI) with the job facts only, and keep them. */
async function refreshCauses(db: Db, p: Providers, eng: Engineer, f: FaultFind, s: FaultFindState): Promise<FaultFindState> {
  const ctx = await context(db, eng, f);
  const input = advisorInput(f, s, ctx);
  let causes = s.causes;
  try { causes = await p.advisor.causes(input); } catch { /* no signal: carry on without suggestions */ }
  return { ...s, causes, advisor: p.advisor.name };
}

/** Safety first: answer the current safety question. A yes or not sure stops the fault finder. */
export async function answerSafety(db: Db, eng: Engineer, id: string, q: SafetyId, a: YesNo) {
  const f = await loadForChange(db, eng, id);
  if (!YES_NO.includes(a)) throw new FaultFinderError('Unknown answer');
  const s = structuredClone(f.state);
  if (isUnsafe(s)) throw new FaultFinderError('This was found unsafe – make it safe first');
  if (currentSafety(s) !== q) throw new FaultFinderError('That isn’t the current question');
  s.safety[q] = a;
  await save(db, eng, f, s);
}

/** KT step 1: state the problem. Needs the safety questions answered first. */
export async function stateProblem(db: Db, p: Providers, eng: Engineer, id: string, statement: string, makeModel: string | null) {
  const f = await loadForChange(db, eng, id);
  let s = structuredClone(f.state);
  if (stageOf(s) !== 'problem') throw new FaultFinderError(isUnsafe(s) ? 'This was found unsafe – make it safe first' : 'Answer the safety questions first');
  const text = statement.trim().slice(0, 160);
  if (!text) throw new FaultFinderError('Say what it should do and what it’s doing');
  s.statement = text;
  const mm = makeModel?.trim().slice(0, 60) || null;
  const next = { ...f, makeModel: mm, makeModelKey: makeModelKey(mm) || null };
  // Prefill what the fault code already tells us.
  if (f.faultCode && !s.facts.lockout) { s.facts.lockout = 'yes'; s.factOrder.push('lockout'); }
  s = await refreshCauses(db, p, eng, next, s);
  if (!nextQuestion(s.causes, s.facts, s.tests)) s.factsDone = true;
  await save(db, eng, f, s, { makeModel: mm, makeModelKey: next.makeModelKey });
}

/** KT step 2: an IS / IS NOT answer. When nothing more would narrow it down, on to "what changed". */
export async function answerFact(db: Db, eng: Engineer, id: string, fact: FactId, value: string) {
  const f = await loadForChange(db, eng, id);
  const s = structuredClone(f.state);
  if (stageOf(s) !== 'facts') throw new FaultFinderError('That isn’t the current question');
  if (!FACT_IDS.includes(fact) || !factQuestion(fact).options.some((o) => o.value === value)) throw new FaultFinderError('Unknown answer');
  if (!s.facts[fact]) s.factOrder.push(fact);
  s.facts[fact] = value;
  if (!nextQuestion(s.causes, s.facts, s.tests)) s.factsDone = true;
  await save(db, eng, f, s);
}

export async function enoughFacts(db: Db, eng: Engineer, id: string) {
  const f = await loadForChange(db, eng, id);
  const s = structuredClone(f.state);
  if (stageOf(s) !== 'facts') return;
  s.factsDone = true;
  await save(db, eng, f, s);
}

/** KT step 3: what's changed. Then the causes are fetched again with everything we know. */
export async function setChanges(db: Db, p: Providers, eng: Engineer, id: string, changes: string[]) {
  const f = await loadForChange(db, eng, id);
  let s = structuredClone(f.state);
  if (stageOf(s) !== 'changes') throw new FaultFinderError('That isn’t the current question');
  s.changes = CHANGE_IDS.filter((c) => changes.includes(c)) as ChangeId[];
  s = await refreshCauses(db, p, eng, f, s);
  await save(db, eng, f, s);
}

/** KT step 5: a test result. The list re-ranks on the next view. */
export async function recordTest(db: Db, eng: Engineer, id: string, causeId: string, result: TestResult | 'undo') {
  const f = await loadForChange(db, eng, id);
  const s = structuredClone(f.state);
  if (stageOf(s) !== 'causes') throw new FaultFinderError('Finish the questions first');
  if (!s.causes.some((c) => c.id === causeId)) throw new FaultFinderError('Unknown cause');
  if (result === 'undo') delete s.tests[causeId];
  else if (result === 'found' || result === 'ok') s.tests[causeId] = result;
  else throw new FaultFinderError('Unknown result');
  await save(db, eng, f, s);
}

/** Gary confirms the fix. Kept against the make and model so it's shown first next time. */
export async function confirmFix(db: Db, eng: Engineer, id: string, causeId: string, fixed: string, partsRaw: string, clock: Clock, ownCause?: string) {
  const f = await loadForChange(db, eng, id);
  const s = structuredClone(f.state);
  if (stageOf(s) !== 'causes') throw new FaultFinderError('Finish the questions first');
  let cause = s.causes.find((c) => c.id === causeId);
  // Something not on the list (or no suggestions at all): Gary names it.
  const own = ownCause?.trim().slice(0, 60);
  if (!cause && causeId === 'other' && own) {
    cause = { id: `own-${makeModelKey(own).replace(/ /g, '-')}`, label: own, why: '', test: '', cost: 1, expects: {} };
    s.causes.push(cause);
  }
  if (!cause) throw new FaultFinderError('Pick what it was');
  const what = fixed.trim().slice(0, 200);
  if (!what) throw new FaultFinderError('Say what you did to fix it');
  s.tests[cause.id] = 'found';
  s.fix = { causeId: cause.id, label: cause.label, fixed: what, parts: parseParts(partsRaw), at: clock.now().toISOString() };
  await save(db, eng, f, s, { confirmedCauseId: cause.id, confirmedCause: cause.label });
}

export async function backFaultFind(db: Db, eng: Engineer, id: string) {
  const f = await loadForChange(db, eng, id);
  const st = stageOf(f.state);
  if (st === 'done' || st === 'unsafe') return;
  await save(db, eng, f, stepBack(f.state));
}

/** The one-tap "found it" text to the customer (Gary can edit it). Once only. */
export async function sendFoundText(db: Db, p: Providers, eng: Engineer, id: string, body: string, clock: Clock): Promise<boolean> {
  const f = await loadForChange(db, eng, id);
  const s = structuredClone(f.state);
  if (!s.fix) throw new FaultFinderError('Confirm the fix first');
  if (s.textSentAt) throw new FaultFinderError('Already sent');
  const e = f.enquiryId ? await getEnquiry(db, eng.id, f.enquiryId) : null;
  if (!e) throw new FaultFinderError('No customer to text for this one');
  const text = body.trim().slice(0, MAX_TEXT);
  if (!text) throw new FaultFinderError('The text is empty');
  const sent = await sendCustomerSms(db, p, eng, e, 'fault_found', text);
  if (sent) { s.textSentAt = clock.now().toISOString(); await save(db, eng, f, s); }
  return sent;
}

/** What goes on the warning notice when it was found unsafe. */
export async function noticePrefill(db: Db, eng: Engineer, id: string) {
  const f = await loadForChange(db, eng, id);
  if (!isUnsafe(f.state)) throw new FaultFinderError('Only for something found unsafe');
  const e = f.enquiryId ? await getEnquiry(db, eng.id, f.enquiryId) : null;
  const found = SAFETY.filter((q) => f.state.safety[q.id] && f.state.safety[q.id] !== 'no').map((q) => q.found);
  return {
    find: f,
    prefill: {
      customerName: e?.customerName ?? '',
      propertyAddress: [e?.address, e?.postcode].filter(Boolean).join(', '),
      appliance: f.makeModel ?? '',
      whatsWrong: `${found.join('. ')}.`,
    },
    phone: e?.customerPhone ?? null,
  };
}

/** What goes on the gas record: the customer's property, the appliance and the defects and remedial work. */
export async function recordPrefill(db: Db, eng: Engineer, id: string) {
  const f = await loadForChange(db, eng, id);
  const d = recordDefects(f.state);
  if (!d) throw new FaultFinderError('Confirm the fix first');
  const e = f.enquiryId ? await getEnquiry(db, eng.id, f.enquiryId) : null;
  const c = e ? await customerForEnquiry(db, eng.id, e.id) : null;
  const props = c ? await listProperties(db, eng.id, c.id) : [];
  const pc = e?.postcode?.replace(/\s+/g, '').toUpperCase();
  const prop = props.find((x) => pc && x.postcode?.replace(/\s+/g, '').toUpperCase() === pc) ?? props[0];
  if (!c || !prop) throw new FaultFinderError('Save them as a customer with their address first');
  const [make, ...model] = (f.makeModel ?? '').split(' ');
  return { find: f, customerId: c.id, propertyId: prop.id, appliance: { make: make ?? '', model: model.join(' '), defects: d.defects, remedial: d.remedial } };
}

/** Link the notice or record back to the fault find. */
export async function linkDocument(db: Db, eng: Engineer, id: string, kind: 'noticeId' | 'recordId', docId: string) {
  const f = await loadForChange(db, eng, id);
  await save(db, eng, f, { ...f.state, [kind]: docId });
}

/** Invoice lines from the parts fitted (price left for Gary to type). */
export async function invoiceLines(db: Db, eng: Engineer, id: string | undefined): Promise<string[]> {
  if (!id || !canFaultFind(eng) || !UUID.test(id)) return [];
  const [f] = await withTenant(db, eng.id, (tx) => tx.select().from(faultFinds).where(eq(faultFinds.id, id)));
  return f?.state.fix?.parts ?? [];
}

