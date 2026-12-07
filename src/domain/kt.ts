/**
 * Z2 fault finder: Kepner-Tregoe problem analysis for Gary on site, as short plain questions.
 *   1. State the problem (one line)   2. IS / IS NOT (the most useful next question only)
 *   3. What changed                   4. Likely causes, quickest cheapest test first
 *   5. Test and record – the list re-ranks; when one cause explains every answer it's "most likely".
 * Pure rules – no database, no AI. The causes come from an Advisor (src/providers/advisor), which
 * says for each cause which answers it fits; the ranking and the "next question" are worked out here.
 *
 * ── For Gary to review ────────────────────────────────────────────────────────────────────────────
 * The safety questions, the IS / IS NOT questions and the "what changed" list are all in this file.
 * Wording says "likely" and "test", never "diagnosis". We never give step-by-step gas procedures –
 * only what to check, and "see the service procedure section in your manuals app".
 * "Not sure" on a safety question counts as yes (same as Z1 – safest).
 * ──────────────────────────────────────────────────────────────────────────────────────────────────
 */

export type YesNo = 'yes' | 'no' | 'unsure';
export const YES_NO: YesNo[] = ['yes', 'no', 'unsure'];
export const YES_NO_LABELS: Record<YesNo, string> = { yes: 'Yes', no: 'No', unsure: 'Not sure' };

// ── Safety first (engineer version), can't be skipped ──
export type SafetyId = 'gas' | 'co' | 'spillage';
export const SAFETY: { id: SafetyId; question: string; hint: string; found: string }[] = [
  { id: 'gas', question: 'Any smell of gas, or signs of a gas escape?', hint: 'Including a failed tightness test or a meter that creeps.', found: 'Smell of gas / gas escape' },
  { id: 'co', question: 'Any sign of carbon monoxide?', hint: 'A CO alarm going off, symptoms in the house, or a high flue gas reading.', found: 'Signs of carbon monoxide' },
  { id: 'spillage', question: 'Any signs of spillage or scorching?', hint: 'Sooting, staining or scorch marks on or around the appliance or flue, or a failed spillage test.', found: 'Signs of spillage or scorching' },
];
export const SAFETY_IDS: SafetyId[] = SAFETY.map((s) => s.id);
export const UNSAFE_STEPS = [
  'Follow the Gas Industry Unsafe Situations Procedure.',
  'Make it safe: turn off or disconnect, and label it.',
  'Fill in a warning notice and explain it to the responsible person.',
];

// ── KT step 2: IS / IS NOT questions ──
export type FactId = 'service' | 'lockout' | 'ignition' | 'pressure' | 'timing' | 'noise' | 'radiators';
export type Dimension = 'What' | 'Where' | 'When' | 'Extent';
export interface FactQuestion { id: FactId; dimension: Dimension; question: string; options: { value: string; label: string }[] }
export const FACTS: FactQuestion[] = [
  { id: 'service', dimension: 'What', question: 'What isn’t working?', options: [
    { value: 'ch_only', label: 'Heating only – hot water fine' },
    { value: 'hw_only', label: 'Hot water only – heating fine' },
    { value: 'both', label: 'Neither heating nor hot water' },
  ] },
  { id: 'lockout', dimension: 'What', question: 'Is it locking out or showing a fault code?', options: [
    { value: 'yes', label: 'Yes – locks out / fault code' },
    { value: 'no', label: 'No – no fault showing' },
  ] },
  { id: 'ignition', dimension: 'Where', question: 'What happens when it’s asked to fire?', options: [
    { value: 'no_try', label: 'Doesn’t even try – no fan, no sparks' },
    { value: 'no_light', label: 'Tries but never lights' },
    { value: 'lights_then_out', label: 'Lights, then goes out' },
    { value: 'lights_ok', label: 'Lights and stays lit' },
  ] },
  { id: 'pressure', dimension: 'Extent', question: 'Is the system pressure dropping?', options: [
    { value: 'fast', label: 'Yes – within a day' },
    { value: 'slow', label: 'Yes – over several days' },
    { value: 'no', label: 'No – it holds' },
  ] },
  { id: 'timing', dimension: 'When', question: 'Every time, or now and then?', options: [
    { value: 'every', label: 'Every time' },
    { value: 'sometimes', label: 'Now and then' },
  ] },
  { id: 'noise', dimension: 'Where', question: 'Any noise from the boiler?', options: [
    { value: 'gurgle', label: 'Gurgling' },
    { value: 'kettle', label: 'Kettling / banging' },
    { value: 'none', label: 'No odd noise' },
  ] },
  { id: 'radiators', dimension: 'Where', question: 'When the heating’s on, are any radiators warm?', options: [
    { value: 'none', label: 'None – all cold' },
    { value: 'some', label: 'Some – others cold' },
    { value: 'all', label: 'All warm, just not hot enough' },
  ] },
];
export const FACT_IDS: FactId[] = FACTS.map((f) => f.id);
export const factQuestion = (id: FactId) => FACTS.find((f) => f.id === id)!;
export const factLabel = (id: FactId, value: string) => factQuestion(id).options.find((o) => o.value === value)?.label ?? value;

// ── KT step 3: what's different / what changed ──
export type ChangeId = 'frost' | 'power_cut' | 'top_up' | 'other_work' | 'new_controls' | 'parts_fitted';
export const CHANGES: { id: ChangeId; label: string }[] = [
  { id: 'frost', label: 'Frosty weather' },
  { id: 'power_cut', label: 'A power cut' },
  { id: 'top_up', label: 'Pressure topped up' },
  { id: 'other_work', label: 'Other work in the house (gas meter, plumbing, building)' },
  { id: 'new_controls', label: 'New thermostat or controls' },
  { id: 'parts_fitted', label: 'Parts fitted recently' },
];
export const CHANGE_IDS: ChangeId[] = CHANGES.map((c) => c.id);
export const changeLabel = (id: ChangeId) => CHANGES.find((c) => c.id === id)?.label ?? id;

// ── KT step 4: likely causes (from the Advisor) ──
export interface Cause {
  id: string;
  label: string;
  /** Why it would cause this, in one line. */
  why: string;
  /** What to check – never how to dismantle. */
  test: string;
  /** 1 = quick and cheap (a look, a gauge reading), 3 = parts off / most expensive. Cheapest tested first. */
  cost: 1 | 2 | 3;
  /** For each IS / IS NOT question, the answers this cause would give. Missing = it could be either. */
  expects: Partial<Record<FactId, string[]>>;
  /** Changes that make this more likely. */
  changes?: ChangeId[];
  /** For the customer text: "Found it – {found}." */
  found?: string;
  /** Usual parts, for the invoice. */
  parts?: string[];
}

export type TestResult = 'found' | 'ok';
export type CauseStatus = 'confirmed' | 'most_likely' | 'possible' | 'doesnt_fit' | 'ruled_out';
export interface Ranked {
  cause: Cause;
  status: CauseStatus;
  /** The answers it explains, and the ones it doesn't – "why it fits, why the others don't". */
  fits: string[];
  against: string[];
  changed: string[];
  /** Times Gary has confirmed this on the same make and model before. */
  before: number;
}

export type Facts = Partial<Record<FactId, string>>;

function explain(c: Cause, facts: Facts, changes: ChangeId[]) {
  const fits: string[] = []; const against: string[] = [];
  for (const id of FACT_IDS) {
    const v = facts[id]; const want = c.expects[id];
    if (!v || !want) continue;
    (want.includes(v) ? fits : against).push(factLabel(id, v));
  }
  const changed = (c.changes ?? []).filter((x) => changes.includes(x)).map(changeLabel);
  return { fits, against, changed };
}

/**
 * Re-rank after every answer and test. Tested and found → confirmed (top). Tested OK → ruled out (bottom).
 * Doesn't fit an answer → below the ones that do. Then: explains more, something changed, seen before
 * on this make and model, and the quickest, cheapest test first.
 * The one cause left that explains every answer is "most likely".
 */
export function rank(causes: Cause[], facts: Facts, changes: ChangeId[], tests: Record<string, TestResult>, history: Record<string, number> = {}): Ranked[] {
  const rows = causes.map((cause, i) => {
    const e = explain(cause, facts, changes);
    const t = tests[cause.id];
    const before = history[cause.id] ?? 0;
    const status: CauseStatus = t === 'found' ? 'confirmed' : t === 'ok' ? 'ruled_out' : e.against.length ? 'doesnt_fit' : 'possible';
    const score = e.fits.length * 2 + e.changed.length + Math.min(before, 3) * 1.5 - cause.cost * 0.4;
    return { row: { cause, status, ...e, before } as Ranked, score, i };
  });
  const order: Record<CauseStatus, number> = { confirmed: 0, most_likely: 1, possible: 1, doesnt_fit: 2, ruled_out: 3 };
  rows.sort((a, b) => order[a.row.status] - order[b.row.status] || a.row.against.length - b.row.against.length || b.score - a.score || a.row.cause.cost - b.row.cause.cost || a.i - b.i);
  const ranked = rows.map((r) => r.row);
  if (!ranked.some((r) => r.status === 'confirmed')) {
    const open = ranked.filter((r) => r.status === 'possible');
    const answered = FACT_IDS.filter((id) => facts[id]).length;
    // One left standing, or the only one that explains every answer given.
    const all = open.filter((r) => answered > 0 && r.fits.length === answered);
    const pick = open.length === 1 && answered > 0 ? open[0] : all.length === 1 ? all[0] : null;
    if (pick) pick.status = 'most_likely';
  }
  // Most likely to the top among the possibles.
  return ranked.sort((a, b) => order[a.status] - order[b.status] || (a.status === 'most_likely' ? -1 : b.status === 'most_likely' ? 1 : 0));
}

/**
 * The most useful next IS / IS NOT question: the unanswered one that splits the causes still standing
 * best (the fewest left whatever the answer). Null when no question would narrow it down any more.
 */
export function nextQuestion(causes: Cause[], facts: Facts, tests: Record<string, TestResult> = {}): FactQuestion | null {
  const standing = causes.filter((c) => !tests[c.id] && explain(c, facts, []).against.length === 0);
  if (standing.length < 2) return null;
  let best: { q: FactQuestion; worst: number; sum: number } | null = null;
  for (const q of FACTS) {
    if (facts[q.id]) continue;
    const groups = q.options.map((o) => standing.filter((c) => !c.expects[q.id] || c.expects[q.id]!.includes(o.value)).length);
    const worst = Math.max(...groups);
    const sum = groups.reduce((a, b) => a + b, 0);
    if (worst >= standing.length) continue; // no answer would rule anything out
    if (!best || worst < best.worst || (worst === best.worst && sum < best.sum)) best = { q, worst, sum };
  }
  return best?.q ?? null;
}

/** "Greenstar 30i: no heating or hot water – EA (no flame detected)". Gary edits it. */
export function suggestStatement(x: { makeModel: string | null; code: string | null; codeMeaning: string | null; summary: string | null }): string {
  const what = x.summary?.trim().replace(/[.\s]+$/, '') || 'not working';
  const code = x.code ? ` – ${x.code}${x.codeMeaning ? ` (${x.codeMeaning})` : ''}` : '';
  return `${x.makeModel?.trim() ? `${x.makeModel.trim()}: ` : ''}${what}${code}`.slice(0, 160);
}

/** Make and model as a key for "last time on this boiler": lower case, single spaces. */
export const makeModelKey = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** What's kept for one fault find (fault_finds.state). */
export interface FaultFindState {
  safety: Partial<Record<SafetyId, YesNo>>;
  statement: string | null;
  facts: Facts;
  /** The order the facts were answered in (for Back). */
  factOrder: FactId[];
  /** Gary tapped "Show likely causes" (or there was nothing left to ask). */
  factsDone: boolean;
  /** Null until step 3 is answered ([] = nothing changed). */
  changes: ChangeId[] | null;
  /** The Advisor's causes, fetched once the facts and changes are in. */
  causes: Cause[];
  advisor: string | null;
  tests: Record<string, TestResult>;
  fix: { causeId: string; label: string; fixed: string; parts: string[]; at: string } | null;
  textSentAt?: string;
  noticeId?: string;
  recordId?: string;
}

export const blankState = (): FaultFindState => ({ safety: {}, statement: null, facts: {}, factOrder: [], factsDone: false, changes: null, causes: [], advisor: null, tests: {}, fix: null });

export type Stage = 'safety' | 'unsafe' | 'problem' | 'facts' | 'changes' | 'causes' | 'done';

/** The safety question Gary is on (in order – none can be skipped), or null when all three are answered. */
export function currentSafety(s: FaultFindState): SafetyId | null {
  return SAFETY_IDS.find((id) => !s.safety[id]) ?? null;
}
export const isUnsafe = (s: FaultFindState) => SAFETY_IDS.some((id) => s.safety[id] === 'yes' || s.safety[id] === 'unsure');
export const safetyPassed = (s: FaultFindState) => SAFETY_IDS.every((id) => s.safety[id] === 'no');

export function stageOf(s: FaultFindState): Stage {
  if (isUnsafe(s)) return 'unsafe';
  if (!safetyPassed(s)) return 'safety';
  if (!s.statement) return 'problem';
  if (!s.factsDone) return 'facts';
  if (!s.changes) return 'changes';
  if (!s.fix) return 'causes';
  return 'done';
}

/** One step back (not past a finished fix, and never back into an unsafe stop). */
export function stepBack(s: FaultFindState): FaultFindState {
  const n = structuredClone(s);
  switch (stageOf(s)) {
    case 'causes': n.changes = null; n.tests = {}; break;
    case 'changes': {
      n.factsDone = false;
      const last = n.factOrder.pop();
      if (last) delete n.facts[last];
      break;
    }
    case 'facts': {
      const last = n.factOrder.pop();
      if (last) delete n.facts[last]; else n.statement = null;
      break;
    }
    case 'problem': { const last = [...SAFETY_IDS].reverse().find((id) => n.safety[id]); if (last) delete n.safety[last]; break; }
    case 'safety': { const last = [...SAFETY_IDS].reverse().find((id) => n.safety[id]); if (last) delete n.safety[last]; break; }
    default: break;
  }
  return n;
}

/** The job note: problem, what was found out, tests and the fix – no retyping. */
export function jobNote(s: FaultFindState, makeModel: string | null): string {
  const lines: string[] = [];
  if (isUnsafe(s)) {
    lines.push(`Unsafe: ${SAFETY.filter((q) => s.safety[q.id] && s.safety[q.id] !== 'no').map((q) => q.found).join('; ')}. Made safe under the Gas Industry Unsafe Situations Procedure.`);
    return lines.join('\n');
  }
  if (s.statement) lines.push(`Problem: ${s.statement}`);
  else if (makeModel) lines.push(`Appliance: ${makeModel}`);
  const facts = s.factOrder.filter((id) => s.facts[id]).map((id) => factLabel(id, s.facts[id]!));
  if (facts.length) lines.push(`Found: ${facts.join('; ')}`);
  if (s.changes?.length) lines.push(`Changed: ${s.changes.map(changeLabel).join('; ')}`);
  const tests = s.causes.filter((c) => s.tests[c.id]).map((c) => `${c.label} – ${s.tests[c.id] === 'found' ? 'found' : 'tested OK'}`);
  if (tests.length) lines.push(`Tests: ${tests.join('; ')}`);
  if (s.fix) lines.push(`Fix: ${s.fix.fixed}${s.fix.parts.length ? ` (parts: ${s.fix.parts.join(', ')})` : ''}`);
  return lines.join('\n');
}

/** Gas record defects and remedial work from the fix. */
export function recordDefects(s: FaultFindState): { defects: string; remedial: string } | null {
  if (!s.fix) return null;
  return { defects: s.fix.label, remedial: `${s.fix.fixed}${s.fix.parts.length ? ` – fitted ${s.fix.parts.join(', ')}` : ''}` };
}

/** The polite "found it" text. */
export function foundText(fix: { found?: string; fixed: string; label: string }): string {
  const what = (fix.found?.trim() || fix.label.trim()).replace(/[.\s]+$/, '');
  return `Found it – ${what.charAt(0).toLowerCase()}${what.slice(1)}. All sorted and working safely now.`;
}

/** Parts typed one per line or comma separated. */
export const parseParts = (raw: string) => raw.split(/[\n,]+/).map((p) => p.trim().slice(0, 80)).filter(Boolean).slice(0, 10);
