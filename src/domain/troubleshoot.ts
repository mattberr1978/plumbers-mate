/**
 * Z1 remote troubleshooting: the step-by-step guide Gary follows on the phone with a customer whose
 * heating has gone off. One question per screen, Yes / No / Not sure.
 *
 * ── For Gary to review ────────────────────────────────────────────────────────────────────────────
 * Every word the customer sees, and every question Gary is shown, is in this one file. Plain-English
 * review list (also asked on his Questions & ideas page):
 *   1. Safety first, can't be skipped: gas smell → stop (0800 111 999); CO alarm or symptoms → stop;
 *      leak / scorch marks / burning smell → switch off at the fused spur, Gary comes out;
 *      anyone vulnerable → priority, offer today.
 *   2. Then, householder checks only (from manufacturers' user guides, never service manuals):
 *      gas supply and prepay credit → power to the boiler → pressure (top up with the filling loop
 *      only if they're comfortable) → fault code / flashing light → frozen condensate pipe (warm, not
 *      boiling, water) → one reset only → timer and thermostat → bleeding radiators → hot water vs
 *      heating.
 *   3. Never: taking the cover off, touching gas valves or parts, anything needing a Gas Safe engineer.
 *   4. Every customer text ends "If you're unsure at any point, stop and leave it for Gary." – except
 *      the two emergency stops, where that line could make someone wait instead of ringing 0800 111 999.
 * "Not sure" on a safety question counts as Yes (Assumed – safest; Gary can change this).
 * ──────────────────────────────────────────────────────────────────────────────────────────────────
 */

export type Answer = 'yes' | 'no' | 'unsure';
export const ANSWERS: Answer[] = ['yes', 'no', 'unsure'];
export const ANSWER_LABELS: Record<Answer, string> = { yes: 'Yes', no: 'No', unsure: 'Not sure' };

export type StepId =
  | 'gas' | 'co' | 'danger' | 'vulnerable'
  | 'supply' | 'power' | 'power_fix' | 'pressure' | 'top_up' | 'code' | 'frozen' | 'thaw' | 'reset'
  | 'controls' | 'radiators' | 'bleed' | 'which';
export type EndId = 'stop_gas' | 'stop_co' | 'unsafe' | 'no_gas' | 'fixed' | 'visit';
export type NodeId = StepId | EndId;
/** Where the common-fault checks begin (picked from the fault code, if there is one). */
type Next = NodeId | 'START';

export type Outcome = 'fixed' | 'visit' | 'unsafe';
export const OUTCOME_LABELS: Record<Outcome, string> = { fixed: 'Fixed by phone', visit: 'Visit needed', unsafe: 'Unsafe – switched off' };

export interface Step {
  id: StepId;
  kind: 'step';
  /** Safety gate questions come first, always. */
  safety: boolean;
  /** What Gary asks. */
  question: string;
  /** A short line under the question for Gary (what to listen for). */
  hint?: string;
  /** The polite text to the customer for this step (greeting and footer are added). */
  text?: string;
  next: Record<Answer, Next>;
  /** What this answer rules out, for the visit notes. */
  notes?: Partial<Record<Answer, string>>;
}

export interface End {
  id: EndId;
  kind: 'end';
  title: string;
  /** What Gary should tell them / do now. */
  say: string;
  text?: string;
  /** The outcome button to highlight. */
  suggest: Outcome;
  emergency?: boolean;
}

export type Node = Step | End;

export const SAFETY_GATE: StepId[] = ['gas', 'co', 'danger', 'vulnerable'];

/** Added to every customer text except the emergency stops. {first} is the engineer's first name. */
export const TEXT_FOOTER = 'If you’re unsure at any point, stop and leave it for {first}.';
/** The text when Gary marks it Fixed by phone. */
export const FIXED_TEXT = 'Glad that’s sorted – any problems, just reply here.';

const step = (s: Omit<Step, 'kind'>): Step => ({ ...s, kind: 'step' });

export const STEPS: Record<StepId, Step> = {
  // ── Safety gate ──
  gas: step({
    id: 'gas', safety: true,
    question: 'Can they smell gas?',
    hint: 'Anywhere in the house, not just by the boiler. If they’re not sure, treat it as yes.',
    next: { yes: 'stop_gas', unsure: 'stop_gas', no: 'co' },
  }),
  co: step({
    id: 'co', safety: true,
    question: 'Is a CO alarm sounding, or does anyone have headaches, dizziness or sickness that eases when they go outside?',
    next: { yes: 'stop_co', unsure: 'stop_co', no: 'danger' },
  }),
  danger: step({
    id: 'danger', safety: true,
    question: 'Any water leaking from the boiler, scorch marks, or burning or electrical smells?',
    next: { yes: 'unsafe', unsure: 'unsafe', no: 'vulnerable' },
  }),
  vulnerable: step({
    id: 'vulnerable', safety: true,
    question: 'Is anyone vulnerable without heating (elderly, a baby, someone unwell)?',
    hint: 'Yes marks the job as priority – try to get there today.',
    next: { yes: 'START', unsure: 'START', no: 'START' },
  }),

  // ── Common faults: householder checks only ──
  supply: step({
    id: 'supply', safety: false,
    question: 'Do their other gas appliances work (the hob)? If they have a prepay meter, is there credit on it?',
    text: 'Could you check if your gas hob works? If you have a prepayment meter, is there credit on it?',
    next: { yes: 'power', unsure: 'power', no: 'no_gas' },
    notes: { yes: 'Gas supply OK' },
  }),
  power: step({
    id: 'power', safety: false,
    question: 'Is there a light or display on the boiler?',
    text: 'Is there a light or display showing on the front of the boiler?',
    next: { yes: 'pressure', no: 'power_fix', unsure: 'power_fix' },
    notes: { yes: 'Power to the boiler OK' },
  }),
  power_fix: step({
    id: 'power_fix', safety: false,
    question: 'Is the switch by the boiler on, and nothing tripped in the fuse box? Is the display on now?',
    text: 'Could you check the switch on the wall near the boiler is on, and that nothing has tripped in the fuse box? Please don’t open the boiler itself.',
    next: { yes: 'pressure', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Power back after switch / fuse box check', no: 'No power to the boiler after switch / fuse box check' },
  }),
  pressure: step({
    id: 'pressure', safety: false,
    question: 'Is the needle on the pressure gauge below 1?',
    hint: 'A photo of the gauge is fine too.',
    text: 'Could you check the pressure gauge on the front of the boiler – is the needle below 1? A photo is fine too.',
    next: { yes: 'top_up', no: 'code', unsure: 'code' },
    notes: { no: 'Pressure OK (1 bar or more)' },
  }),
  top_up: step({
    id: 'top_up', safety: false,
    question: 'Only if they’re comfortable: topped up with the filling loop to between 1 and 1.5 – is it working now?',
    hint: 'If the pressure drops again over the next few days there’s a leak – that needs a visit.',
    text: 'Only if you’re comfortable: under the boiler there’s a filling loop (a silver hose or a small tap). Open it slowly until the needle is between 1 and 1.5, then close it firmly and press reset once. If it doesn’t look like that, or won’t close, leave it.',
    next: { yes: 'fixed', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Low pressure – topped up', no: 'Low pressure – topped up, still not working' },
  }),
  code: step({
    id: 'code', safety: false,
    question: 'Is the boiler showing a fault code or a flashing light?',
    text: 'Is the boiler showing a code or a flashing light? If so, what does it say?',
    next: { yes: 'frozen', no: 'controls', unsure: 'controls' },
    notes: { no: 'No fault code showing' },
  }),
  frozen: step({
    id: 'frozen', safety: false,
    question: 'Is it freezing outside, and is the boiler gurgling (or showing a condensate code)?',
    hint: 'The condensate pipe is the white plastic pipe from the boiler to a drain outside.',
    next: { yes: 'thaw', no: 'reset', unsure: 'reset' },
    notes: { no: 'Not a frozen condensate pipe' },
  }),
  thaw: step({
    id: 'thaw', safety: false,
    question: 'Warm water poured along the outside pipe, then one reset – is it working now?',
    text: 'It may be the white plastic pipe from the boiler to the drain outside that has frozen. If you’re comfortable, pour warm (not boiling) water slowly along the outside part of the pipe, then press the reset button on the boiler once.',
    next: { yes: 'fixed', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Frozen condensate pipe – thawed', no: 'Condensate pipe thawed – still locked out' },
  }),
  reset: step({
    id: 'reset', safety: false,
    question: 'One reset only: has it come back on and stayed on?',
    hint: 'If it locks out again, don’t keep resetting – it needs a visit.',
    text: 'Could you press the reset button on the boiler once – just once – and let me know if it comes back on? If it stops again, leave it and I’ll come out.',
    next: { yes: 'fixed', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Reset once – working', no: 'Reset once – locked out again' },
  }),
  controls: step({
    id: 'controls', safety: false,
    question: 'Timer set to on and the thermostat turned up above the room temperature – is the heating working now?',
    text: 'Could you check the timer is set to on (or press the boost button) and turn the room thermostat up above the room temperature? Then give it 10 minutes.',
    next: { yes: 'fixed', no: 'radiators', unsure: 'radiators' },
    notes: { yes: 'Timer / thermostat settings', no: 'Timer and thermostat checked' },
  }),
  radiators: step({
    id: 'radiators', safety: false,
    question: 'Is it only some radiators cold, or cold at the top and warm at the bottom?',
    text: 'Is it only some radiators that are cold, or cold at the top and warm at the bottom?',
    next: { yes: 'bleed', no: 'which', unsure: 'which' },
    notes: { no: 'Not just air in the radiators' },
  }),
  bleed: step({
    id: 'bleed', safety: false,
    question: 'Bled the cold radiators and the pressure is still above 1 – better now?',
    text: 'Only if you’re comfortable: turn the heating off, then use a radiator key to open the little valve at the top corner of the cold radiator until water comes out, and close it. Afterwards check the pressure gauge is still above 1.',
    next: { yes: 'fixed', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Air in the radiators – bled', no: 'Radiators bled – still cold' },
  }),
  which: step({
    id: 'which', safety: false,
    question: 'Is it hot water but no heating, or heating but no hot water?',
    hint: 'Either way it needs a visit – this helps you bring the right parts.',
    text: 'Do you have hot water but no heating, or heating but no hot water? It helps me bring the right parts.',
    next: { yes: 'visit', no: 'visit', unsure: 'visit' },
    notes: { yes: 'Hot water / heating only one working – check diverter or zone valve' },
  }),
};

export const ENDS: Record<EndId, End> = {
  stop_gas: {
    id: 'stop_gas', kind: 'end', emergency: true, suggest: 'unsafe',
    title: 'Stop – gas smell',
    say: 'Tell them now: no switches or flames, open windows, gas off at the meter if they can, get out and ring 0800 111 999. Marked as a gas job.',
    text: 'Please don’t use switches or flames, open windows, turn off the gas at the meter if you can, leave the property and call the National Gas Emergency Service on 0800 111 999 now.',
  },
  stop_co: {
    id: 'stop_co', kind: 'end', emergency: true, suggest: 'unsafe',
    title: 'Stop – possible carbon monoxide',
    say: 'Tell them now: boiler off, windows open, everyone outside, ring 0800 111 999 – and 999 or NHS 111 if anyone feels unwell. Marked urgent.',
    text: 'Turn the boiler off, open windows, get everyone outside, call 0800 111 999 – and 999 or NHS 111 if anyone feels unwell.',
  },
  unsafe: {
    id: 'unsafe', kind: 'end', suggest: 'unsafe',
    title: 'Switch it off – needs a visit',
    say: 'Ask them to switch it off at the fused spur and not use it. You’ll need to go out.',
    text: 'Please switch it off at the fused spur and don’t use it (that’s the switch on the wall by the boiler) – I’ll come out.',
  },
  no_gas: {
    id: 'no_gas', kind: 'end', suggest: 'fixed',
    title: 'Looks like the gas supply',
    say: 'Nothing gas works: prepay – top up or use the emergency credit. Otherwise they should ring their gas supplier.',
    text: 'It sounds like the gas supply rather than the boiler. If you have a prepayment meter, top it up or use the emergency credit; otherwise please call your gas supplier.',
  },
  fixed: {
    id: 'fixed', kind: 'end', suggest: 'fixed',
    title: 'Sounds sorted',
    say: 'Check it’s working properly before you hang up.',
  },
  visit: {
    id: 'visit', kind: 'end', suggest: 'visit',
    title: 'Needs a visit',
    say: 'Book them in. What you’ve ruled out goes with the job.',
  },
};

export const NODES: Record<NodeId, Node> = { ...STEPS, ...ENDS };

export const isEnd = (n: Node): n is End => n.kind === 'end';

/** Which common-fault check to start with, from the G5 fault code's meaning (if there is one). */
export function startStepFor(fault: { meaning: string } | null | undefined): StepId {
  if (!fault) return 'supply';
  if (/pressure too low/i.test(fault.meaning)) return 'pressure';
  if (/flame|light|ignition/i.test(fault.meaning)) return 'supply';
  return 'reset';
}

export interface Answered { step: StepId; answer: Answer; at: string }

export interface Walk {
  /** Where the guide is now. */
  node: Node;
  /** The answers that got us here, in order (anything out of order is dropped). */
  path: Answered[];
}

/**
 * Replay the answers from the first gate question. An answer only counts if it is for the step the
 * guide is on, so no step can be reached without passing the gate, and nothing follows a stop.
 */
export function walk(answers: Answered[], start: StepId = 'supply'): Walk {
  let node: Node = STEPS.gas;
  const path: Answered[] = [];
  for (const a of answers) {
    if (isEnd(node) || a.step !== node.id || !ANSWERS.includes(a.answer)) break;
    const next: Next = node.next[a.answer];
    path.push(a);
    node = NODES[next === 'START' ? start : next];
  }
  return { node, path };
}

/** All four gate questions answered without a stop. */
export function gatePassed(w: Walk): boolean {
  return SAFETY_GATE.every((id, i) => w.path[i]?.step === id);
}

/** Safety-gate answers that should mark the enquiry. */
export function safetyMark(a: Pick<Answered, 'step' | 'answer'>): 'gas' | 'co' | 'vulnerable' | null {
  if (a.answer === 'no') return null;
  if (a.step === 'gas') return 'gas';
  if (a.step === 'co') return 'co';
  if (a.step === 'vulnerable') return 'vulnerable';
  return null;
}

/** "Gas supply OK", "Reset once – locked out again"… for the visit notes. */
export function ruledOut(path: Answered[]): string[] {
  return path.map((a) => STEPS[a.step]?.notes?.[a.answer]).filter((s): s is string => !!s);
}

/** The customer's text for a step: "Hi Sam, it's Gary. …  If you're unsure at any point, stop and leave it for Gary." */
export function customerText(id: NodeId, who: { customerName: string | null; engineerFirst: string }): string {
  const n = NODES[id];
  if (!n.text) return '';
  const first = who.customerName?.trim().split(/\s+/)[0];
  const hello = `Hi${first ? ` ${first}` : ''}, it’s ${who.engineerFirst}.`;
  const emergency = isEnd(n) && n.emergency;
  return [hello, n.text, emergency ? '' : TEXT_FOOTER.replace('{first}', who.engineerFirst)].filter(Boolean).join(' ');
}

/** Progress for the line at the top: the gate is 4 questions; the checks are at most 8 more. */
export function progress(w: Walk): { label: string; fraction: number } {
  if (isEnd(w.node)) return { label: 'Finished', fraction: 1 };
  const n = w.path.length;
  if (n < SAFETY_GATE.length) return { label: `Safety check ${n + 1} of ${SAFETY_GATE.length}`, fraction: n / 12 };
  return { label: `Check ${n - SAFETY_GATE.length + 1}`, fraction: Math.min(n / 12, 0.92) };
}

/** What's kept on the enquiry (enquiries.troubleshoot). */
export interface TroubleshootLog {
  startedAt: string;
  answers: Answered[];
  outcome: { kind: Outcome; note: string | null; ruledOut: string[]; at: string } | null;
}
