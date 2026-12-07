import { describe, expect, it } from 'vitest';
import {
  ANSWERS, NODES, SAFETY_GATE, TEXT_FOOTER, STEPS, customerText, gatePassed, isEnd, ruledOut, startStepFor, walk, type Answer, type StepId,
} from '@/domain/troubleshoot';

const a = (step: StepId, answer: Answer) => ({ step, answer, at: '2026-12-07T10:00:00.000Z' });
const throughGate = [a('gas', 'no'), a('co', 'no'), a('danger', 'no'), a('vulnerable', 'no')];

describe('the safety gate', () => {
  it('always starts with gas, then CO, then danger signs, then vulnerable people', () => {
    expect(SAFETY_GATE).toEqual(['gas', 'co', 'danger', 'vulnerable']);
    expect(walk([]).node.id).toBe('gas');
  });

  it.each<Answer>(['yes', 'unsure'])('a gas smell (%s) ends the guide with the emergency text', (ans) => {
    const w = walk([a('gas', ans)]);
    expect(w.node.id).toBe('stop_gas');
    expect(isEnd(w.node)).toBe(true);
    expect(w.node.text).toContain('0800 111 999');
    expect(w.node.text).toMatch(/don.t use switches or flames, open windows, turn off the gas at the meter if you can, leave the property/);
  });

  it.each<Answer>(['yes', 'unsure'])('a CO alarm or symptoms (%s) ends the guide with the emergency text', (ans) => {
    const w = walk([a('gas', 'no'), a('co', ans)]);
    expect(w.node.id).toBe('stop_co');
    expect(isEnd(w.node)).toBe(true);
    expect(w.node.text).toMatch(/Turn the boiler off, open windows, get everyone outside, call 0800 111 999/);
    expect(w.node.text).toMatch(/999 or NHS 111/);
  });

  it('nothing comes after an emergency stop – later answers are ignored', () => {
    expect(walk([a('gas', 'yes'), a('co', 'no')]).node.id).toBe('stop_gas');
    expect(walk([a('gas', 'no'), a('co', 'yes'), a('danger', 'no')]).node.id).toBe('stop_co');
  });

  it('a leak, scorch marks or burning smell: switch it off, Gary comes out', () => {
    const w = walk([a('gas', 'no'), a('co', 'no'), a('danger', 'yes')]);
    expect(w.node.id).toBe('unsafe');
    expect(w.node.text).toMatch(/switch it off at the fused spur and don.t use it/);
  });

  it('no check step can be reached without passing every gate question first', () => {
    // Answers for a later step, given out of order, never move the guide on.
    for (const step of Object.keys(STEPS) as StepId[]) {
      if (step === 'gas') continue;
      expect(walk([a(step, 'no')]).node.id).toBe('gas');
      expect(walk([a(step, 'yes')]).node.id).toBe('gas');
    }
    expect(walk([a('gas', 'no'), a('danger', 'no')]).node.id).toBe('co');
    // Every route through the guide passes the gate in order.
    const routes: Answer[][] = [];
    const explore = (answers: ReturnType<typeof a>[]) => {
      const w = walk(answers);
      if (isEnd(w.node)) {
        const gateSeen = w.path.map((p) => p.step).slice(0, SAFETY_GATE.length);
        const stoppedEarly = ['stop_gas', 'stop_co', 'unsafe'].includes(w.node.id);
        if (!stoppedEarly) expect(gateSeen).toEqual(SAFETY_GATE);
        routes.push(w.path.map((p) => p.answer));
        return;
      }
      for (const ans of ANSWERS) explore([...answers, a(w.node.id as StepId, ans)]);
    };
    explore([]);
    expect(routes.length).toBeGreaterThan(20);
  });

  it('gatePassed only once all four gate questions are answered without a stop', () => {
    expect(gatePassed(walk(throughGate.slice(0, 3)))).toBe(false);
    expect(gatePassed(walk(throughGate))).toBe(true);
    expect(gatePassed(walk([a('gas', 'yes')]))).toBe(false);
  });
});

describe('the common faults', () => {
  it('starts with the gas supply when there is no fault code', () => {
    expect(walk(throughGate).node.id).toBe('supply');
  });

  it('a low-pressure code jumps straight to the pressure check; a flame code to the gas supply; others to one reset', () => {
    expect(startStepFor({ meaning: 'water pressure too low' })).toBe('pressure');
    expect(startStepFor({ meaning: 'no flame detected when lighting' })).toBe('supply');
    expect(startStepFor({ meaning: 'failed to light at start-up (lockout)' })).toBe('supply');
    expect(startStepFor({ meaning: 'overheat – safety limit tripped' })).toBe('reset');
    expect(startStepFor(null)).toBe('supply');
    expect(walk(throughGate, 'pressure').node.id).toBe('pressure');
  });

  it('low pressure: topped up and working ends as fixed, with the filling-loop steps in the text', () => {
    const w = walk([...throughGate, a('supply', 'yes'), a('power', 'yes'), a('pressure', 'yes')]);
    expect(w.node.id).toBe('top_up');
    expect(w.node.text).toMatch(/filling loop/);
    expect(w.node.text).toMatch(/1 and 1\.5/);
    expect(walk([...w.path, a('top_up', 'yes')]).node.id).toBe('fixed');
    expect(walk([...w.path, a('top_up', 'no')]).node.id).toBe('visit');
  });

  it('reset once only: a second lockout means a visit', () => {
    const w = walk([...throughGate, a('reset', 'no')], 'reset');
    expect(w.node.id).toBe('visit');
    expect(STEPS.reset.text).toMatch(/once/);
  });

  it('frozen condensate: warm, not boiling, water along the outside pipe', () => {
    expect(STEPS.thaw.text).toMatch(/warm \(not boiling\) water/);
  });

  it('records what has been ruled out for the visit', () => {
    const path = [...throughGate, a('supply', 'yes'), a('power', 'yes'), a('pressure', 'no'), a('code', 'yes'), a('frozen', 'no'), a('reset', 'no')];
    const out = ruledOut(path);
    expect(out).toContain('Gas supply OK');
    expect(out).toContain('Pressure OK (1 bar or more)');
    expect(out).toContain('Reset once – locked out again');
  });
});

describe('wording', () => {
  const texts = Object.values(NODES).filter((n) => n.text).map((n) => ({ id: n.id, text: n.text! }));

  it('every customer text ends "If you’re unsure at any point, stop and leave it for Gary." (except the emergency stops)', () => {
    for (const t of texts) {
      const body = customerText(t.id, { customerName: 'Sam Smith', engineerFirst: 'Gary' });
      if (t.id === 'stop_gas' || t.id === 'stop_co') expect(body).not.toContain(TEXT_FOOTER);
      else expect(body.endsWith(TEXT_FOOTER.replace('{first}', 'Gary'))).toBe(true);
    }
  });

  it('texts are polite and from Gary by name', () => {
    expect(customerText('pressure', { customerName: 'Sam Smith', engineerFirst: 'Gary' })).toMatch(/^Hi Sam, it’s Gary\. Could you check the pressure gauge on the front of the boiler – is the needle below 1\? A photo is fine too\./);
    expect(customerText('pressure', { customerName: null, engineerFirst: 'Gary' })).toMatch(/^Hi, it’s Gary\./);
  });

  it('never asks a customer to take the cover off, touch gas valves or parts', () => {
    for (const t of texts) {
      expect(t.text).not.toMatch(/remove the (?:boiler )?(?:cover|casing|panel)|take the (?:cover|casing|front) off|(?:open|turn|adjust) the gas valve|unscrew/i);
    }
  });
});
