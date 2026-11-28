import { describe, it, expect } from 'vitest';
import { rulesReader } from '@/providers/reader/rules';

const read = (t: string) => rulesReader().read(t);

describe('rules reader', () => {
  it('pulls out name, address, postcode, boiler, flag and summary', async () => {
    const r = await read("Hi it's Mrs Patel, 14 Manor Road SE9 4AB, my Worcester combi isn't firing, no heating or hot water since this morning");
    expect(r).toMatchObject({ customerName: 'Mrs Patel', address: '14 Manor Road', postcode: 'SE9 4AB', boilerMake: 'Worcester Bosch', flags: ['no_heat'] });
    expect(r.summary).toMatch(/^Worcester combi isn't firing/);
    expect(r.summary!.length).toBeLessThanOrEqual(90);
  });

  it('spots a gas smell and does not take "this is urgent" as a name', async () => {
    const r = await read('This is urgent, I can smell gas in the kitchen');
    expect(r.customerName).toBeNull();
    expect(r.flags).toContain('gas_smell');
  });

  it('does not take "it\'s the boiler" as a name', async () => {
    const r = await read("It's the boiler again, leaking all over the floor");
    expect(r.customerName).toBeNull();
    expect(r.flags).toEqual(['leak']);
  });

  it('handles "my name is" and vulnerable people', async () => {
    const r = await read('My name is Tom Reed, elderly mum has no hot water');
    expect(r.customerName).toBe('Tom Reed');
    expect(r.flags).toEqual(['no_heat', 'vulnerable']);
  });

  it('invents nothing from empty or mumbled messages', async () => {
    for (const t of ['', 'um hello?', '07700 900123']) {
      const r = await read(t);
      expect(r).toEqual({ customerName: null, address: null, postcode: null, summary: t === 'um hello?' ? null : null, boilerMake: null, flags: [] });
    }
  });
});
