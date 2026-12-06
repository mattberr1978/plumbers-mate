import { describe, expect, it } from 'vitest';
import messages from '../../data/fault-code-messages.json';
import { FAULT_MAKES, faultCopyText, faultLine, faultMeansNoHeat, findFaultCode } from '@/domain/fault-codes';

type Msg = { text: string; make: string | null; code: string | null; known?: boolean; model?: string; readerMake?: string };

describe('fault code data', () => {
  it('covers the six makes with a short list each, a source link and likely causes', () => {
    expect(FAULT_MAKES.map((m) => m.make)).toEqual(['Worcester Bosch', 'Vaillant', 'Baxi', 'Ideal', 'Glow-worm', 'Viessmann']);
    for (const m of FAULT_MAKES) {
      expect(m.codes.length).toBeLessThanOrEqual(10);
      expect(m.source).toMatch(/^https:\/\//);
      for (const c of m.codes) {
        expect(c.likely.length).toBeGreaterThanOrEqual(1);
        expect(c.likely.length).toBeLessThanOrEqual(3);
        expect(m.varies).not.toContain(c.code);
      }
    }
  });
});

describe('findFaultCode – demo messages', () => {
  it('has at least 20 messages', () => expect(messages.length).toBeGreaterThanOrEqual(20));
  for (const m of messages as Msg[]) {
    it(m.text, () => {
      const f = findFaultCode(m.text, m.readerMake ?? null);
      if (m.code === null) return expect(f).toBeNull();
      expect(f?.code).toBe(m.code);
      expect(f?.make ?? null).toBe(m.make);
      expect(!!f?.entry).toBe(!!m.known);
      if (m.model) expect(f?.model).toBe(m.model);
    });
  }
});

describe('findFaultCode – edge cases', () => {
  it('takes the make from the reader when the message does not say it', () => {
    expect(findFaultCode('it is showing F28 again', 'Vaillant')?.entry?.code).toBe('F28');
  });
  it('never reads a postcode or phone number as a code', () => {
    expect(findFaultCode('Vaillant boiler, SE12 8AA, 07700 900128')).toBeNull();
    expect(findFaultCode('Worcester in E9, ring 07700 900128')).toBeNull();
    expect(findFaultCode('call me on 07700 900128 or SE12 8AA')).toBeNull();
  });
  it('a code with no known make has no meaning', () => {
    const f = findFaultCode('showing F28')!;
    expect(faultLine(f)).toBe('Code F28 – make not known');
  });
  it('marks codes that mean different things on different models', () => {
    const f = findFaultCode('Baxi showing E118')!;
    expect(f.varies).toBe(true);
    expect(faultLine(f)).toMatch(/different things on different models/);
  });
});

describe('wording', () => {
  it('the fault line says likely, never diagnosis', () => {
    const line = faultLine(findFaultCode('Worcester showing EA')!);
    expect(line).toBe('Worcester Bosch · EA – no flame detected when lighting. Likely: gas supply off, ignition, blocked condensate pipe.');
    expect(line).not.toMatch(/diagnos/i);
  });
  it('copy text is make, model and code', () => {
    expect(faultCopyText(findFaultCode('Worcester Bosch Greenstar 30i – EA showing')!)).toBe('Worcester Bosch Greenstar 30i – EA');
    expect(faultCopyText(findFaultCode('Vaillant F28')!)).toBe('Vaillant – F28');
  });
});

describe('faultMeansNoHeat', () => {
  it('a lockout code means no heat', () => {
    const t = 'Vaillant showing F28';
    expect(faultMeansNoHeat(findFaultCode(t), t)).toBe(true);
  });
  it('not when they say the heating still works', () => {
    const t = 'Vaillant showing F28 now and then but the heating is still working';
    expect(faultMeansNoHeat(findFaultCode(t), t)).toBe(false);
  });
  it('not for a sensor code or an unknown make', () => {
    expect(faultMeansNoHeat(findFaultCode('Vaillant F0'), 'Vaillant F0')).toBe(false);
    expect(faultMeansNoHeat(findFaultCode('showing F28'), 'showing F28')).toBe(false);
  });
});
