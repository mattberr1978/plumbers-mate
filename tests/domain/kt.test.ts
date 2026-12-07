import { describe, expect, it } from 'vitest';
import {
  FACTS, blankState, currentSafety, foundText, jobNote, makeModelKey, nextQuestion, parseParts, rank, recordDefects, stageOf, stepBack, suggestStatement,
  type FaultFindState,
} from '@/domain/kt';
import { COMMON_CAUSES } from '@/providers/advisor/fake';

const passed = (): FaultFindState => ({ ...blankState(), safety: { gas: 'no', co: 'no', spillage: 'no' } });

describe('safety first', () => {
  it('asks gas, then CO, then spillage, in order', () => {
    const s = blankState();
    expect(currentSafety(s)).toBe('gas');
    s.safety.gas = 'no';
    expect(currentSafety(s)).toBe('co');
    s.safety.co = 'no';
    expect(currentSafety(s)).toBe('spillage');
  });
  it('a yes or not sure stops it: unsafe, never on to the problem', () => {
    expect(stageOf({ ...blankState(), safety: { gas: 'yes' } })).toBe('unsafe');
    expect(stageOf({ ...blankState(), safety: { gas: 'no', co: 'unsure' } })).toBe('unsafe');
    expect(stageOf({ ...blankState(), safety: { gas: 'no', co: 'no', spillage: 'yes' } })).toBe('unsafe');
  });
  it('can’t reach the KT steps until all three are no', () => {
    expect(stageOf({ ...blankState(), safety: { gas: 'no', co: 'no' } })).toBe('safety');
    expect(stageOf(passed())).toBe('problem');
  });
});

describe('ranking (KT IS / IS NOT)', () => {
  it('heating only, hot water fine: the diverter and controls fit, a condensate blockage doesn’t', () => {
    const r = rank(COMMON_CAUSES, { service: 'ch_only' }, [], {});
    const ids = r.filter((x) => x.status === 'possible' || x.status === 'most_likely').map((x) => x.cause.id);
    expect(ids).toContain('diverter');
    expect(ids).toContain('controls');
    const cond = r.find((x) => x.cause.id === 'condensate')!;
    expect(cond.status).toBe('doesnt_fit');
    expect(cond.against).toEqual(['Heating only – hot water fine']);
  });
  it('marks the one cause that explains every answer as most likely', () => {
    const r = rank(COMMON_CAUSES, { service: 'both', lockout: 'yes', pressure: 'fast' }, [], {});
    expect(r[0].cause.id).toBe('pressure_leak');
    expect(r[0].status).toBe('most_likely');
    expect(r.filter((x) => x.status === 'most_likely')).toHaveLength(1);
  });
  it('re-ranks after a test: tested OK goes to the bottom, found goes to the top', () => {
    const facts = { service: 'both', lockout: 'yes', ignition: 'no_light', pressure: 'no' } as const;
    const before = rank(COMMON_CAUSES, facts, [], {});
    // Quickest, cheapest test first: inlet pressure before the gas valve.
    const order = before.map((x) => x.cause.id);
    expect(order.indexOf('gas_supply')).toBeLessThan(order.indexOf('gas_valve'));
    const after = rank(COMMON_CAUSES, facts, [], { gas_supply: 'ok' });
    expect(after.at(-1)!.cause.id).toBe('gas_supply');
    expect(after.at(-1)!.status).toBe('ruled_out');
    const found = rank(COMMON_CAUSES, facts, [], { gas_supply: 'ok', electrode: 'found' });
    expect(found[0]).toMatchObject({ status: 'confirmed', cause: { id: 'electrode' } });
  });
  it('what changed and Gary’s own history push a cause up', () => {
    const base = rank(COMMON_CAUSES, { service: 'both', lockout: 'yes' }, [], {});
    const frosty = rank(COMMON_CAUSES, { service: 'both', lockout: 'yes' }, ['frost'], {});
    expect(frosty.findIndex((x) => x.cause.id === 'condensate')).toBeLessThanOrEqual(base.findIndex((x) => x.cause.id === 'condensate'));
    expect(frosty.find((x) => x.cause.id === 'condensate')!.changed).toEqual(['Frosty weather']);
    const hist = rank(COMMON_CAUSES, { service: 'both', lockout: 'yes' }, [], {}, { electrode: 2 });
    expect(hist.find((x) => x.cause.id === 'electrode')!.before).toBe(2);
    expect(hist.findIndex((x) => x.cause.id === 'electrode')).toBeLessThan(base.findIndex((x) => x.cause.id === 'electrode'));
  });
});

describe('the most useful next question', () => {
  it('asks the question that splits the causes best: whatever the answer, some are ruled out', () => {
    const q = nextQuestion(COMMON_CAUSES, {})!;
    const left = (v: string) => rank(COMMON_CAUSES, { [q.id]: v }, [], {}).filter((x) => x.status !== 'doesnt_fit').length;
    for (const o of q.options) expect(left(o.value)).toBeLessThan(COMMON_CAUSES.length);
    // …and no other question has a better worst case.
    const worst = (id: typeof q.id, opts: { value: string }[]) => Math.max(...opts.map((o) => rank(COMMON_CAUSES, { [id]: o.value }, [], {}).filter((x) => x.status !== 'doesnt_fit').length));
    const mine = worst(q.id, q.options);
    for (const other of FACTS) expect(worst(other.id, other.options)).toBeGreaterThanOrEqual(mine);
  });
  it('never asks something already answered, and stops when nothing would narrow it down', () => {
    const q = nextQuestion(COMMON_CAUSES, { service: 'both' });
    expect(q).not.toBeNull();
    expect(q!.id).not.toBe('service');
    expect(nextQuestion(COMMON_CAUSES.slice(0, 1), {})).toBeNull();
  });
});

describe('outputs', () => {
  const done: FaultFindState = {
    ...passed(), statement: 'Greenstar 30i: no CH, HW fine', facts: { service: 'ch_only', lockout: 'no' }, factOrder: ['service', 'lockout'], factsDone: true, changes: ['frost'],
    causes: COMMON_CAUSES, advisor: 'rules', tests: { controls: 'ok', diverter: 'found' },
    fix: { causeId: 'diverter', label: 'Diverter valve', fixed: 'Replaced diverter cartridge', parts: ['Diverter valve cartridge'], at: '2026-12-07T10:00:00Z' },
  };
  it('writes the job note: problem, what was found, tests and the fix', () => {
    const n = jobNote(done, 'Greenstar 30i');
    expect(n).toContain('Problem: Greenstar 30i: no CH, HW fine');
    expect(n).toContain('Found: Heating only – hot water fine; No – no fault showing');
    expect(n).toContain('Changed: Frosty weather');
    expect(n).toContain('Controls or zone valve – not calling for heat – tested OK');
    expect(n).toContain('Fix: Replaced diverter cartridge (parts: Diverter valve cartridge)');
  });
  it('fills the gas record defects and remedial work', () => {
    expect(recordDefects(done)).toEqual({ defects: 'Diverter valve', remedial: 'Replaced diverter cartridge – fitted Diverter valve cartridge' });
    expect(recordDefects(passed())).toBeNull();
  });
  it('an unsafe note says what was found and that it was made safe', () => {
    expect(jobNote({ ...blankState(), safety: { gas: 'no', co: 'yes' } }, null)).toMatch(/Signs of carbon monoxide.*Unsafe Situations Procedure/);
  });
  it('the polite customer text', () => {
    expect(foundText({ found: 'the condensate trap was blocked', fixed: 'x', label: 'y' })).toBe('Found it – the condensate trap was blocked. All sorted and working safely now.');
    expect(foundText({ fixed: 'x', label: 'Pump stuck' })).toBe('Found it – pump stuck. All sorted and working safely now.');
  });
  it('suggests the problem statement from what we know', () => {
    expect(suggestStatement({ makeModel: 'Worcester Bosch Greenstar 30i', code: 'EA', codeMeaning: 'no flame detected', summary: 'No heating or hot water.' }))
      .toBe('Worcester Bosch Greenstar 30i: No heating or hot water – EA (no flame detected)');
    expect(suggestStatement({ makeModel: null, code: null, codeMeaning: null, summary: null })).toBe('not working');
  });
  it('parts, make/model keys', () => {
    expect(parseParts('Pump, Fan\n\n Gasket ')).toEqual(['Pump', 'Fan', 'Gasket']);
    expect(makeModelKey(' Worcester  Bosch Greenstar-30i ')).toBe('worcester bosch greenstar 30i');
  });
});

describe('back', () => {
  it('steps back one answer at a time', () => {
    const s: FaultFindState = { ...passed(), statement: 'x', facts: { service: 'both' }, factOrder: ['service'] };
    const b = stepBack(s);
    expect(b.facts).toEqual({});
    expect(stageOf(b)).toBe('facts');
    expect(stageOf(stepBack(b))).toBe('problem');
  });
});
