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

describe('rules reader – gaps found by the 30-example evaluation', () => {
  it.each([
    ["the radiators are stone cold", ['no_heat']],
    ['Heating not coming on at all', ['no_heat']],
    ["me mum's 90 and she's freezing", ['no_heat', 'vulnerable']],
    ["I'm 84 and need a service", ['vulnerable']],
    ['there\'s a drip under the kitchen sink', ['leak']],
    ["I think I've got a gas leak", ['gas_smell']],
  ])('"%s" → %j', async (t, flags) => {
    expect((await read(t)).flags).toEqual(flags);
  });

  it('reads a sign-off name at the end of a text', async () => {
    expect((await read('Do you do landlord certs? I have 3 properties in Catford. Rob')).customerName).toBe('Rob');
    expect((await read('Smell of gas by the meter, Hither Green SE13 6RH, Chris')).customerName).toBe('Chris');
    expect((await read('Can you come Tuesday? Thanks')).customerName).toBeNull();
    expect((await read('Boiler broken in Lewisham')).customerName).toBeNull();
  });

  it('reads "number 40 on Brightside Road" as an address', async () => {
    expect((await read('from number 40 on Brightside Road, no heat')).address).toBe('40 Brightside Road');
  });
});

describe('rules reader – summaries Gary can read at a glance', () => {
  it.each([
    ['Hello this is Tom Reed I\'m at 3 Hill Road SE3 7AA looking for a quote for a new combi boiler', /^Looking for a quote for a new combi boiler/],
    ['Morning my name is Priya Shah I\'m a landlord I need a gas safety certificate for my flat at 9 Woodyates Road SE12 9JD', /^I'm a landlord I need a gas safety certificate for my flat$/],
    ['Hello Gary it\'s Sue Mills again you did my service last year it\'s due again, 41 Burnt Ash Lane BR1 5DH', /^You did my service last year it's due again$/],
    ['Good afternoon this is Margaret Ellis 72 Southbrook Road SE12 8LJ I\'m 84 and my Potterton needs its annual service please', /^I'm 84 and my Potterton needs its annual service please$/],
    ['Hi Gary, Lucy here. Radiators upstairs are cold but downstairs fine. SE12 9BT.', /^Radiators upstairs are cold but downstairs fine$/],
    ['Boiler pressure on 0.5 and losing heat. Worcester greenstar. 22 Upwood Road SE12 8AA', /^Boiler pressure on 0\.5 and losing heat/],
    ['This is Karen at 12 Micheldever Road SE12 8LX. Water dripping through kitchen ceiling from bathroom!!', /^Water dripping through kitchen ceiling from bathroom$/],
    ["hi there no hot water at all heating works fine though it's a baxi I'm in Eltham S E 9 1 Q P", /^No hot water at all heating works fine though it's a baxi$/],
    ['Yeah hiya it\'s Bev from flat 2 on Burnt Ash Hill the Ideal\'s showing an F1', /^From flat 2 on Burnt Ash Hill the Ideal's showing an F1$/],
    ['um hello yeah it\'s the boiler again', /^It's the boiler again$/],
    ['It\'s Ravi Patel calling, heating comes on but radiators only lukewarm, SE9 5HX', /^Heating comes on but radiators only lukewarm$/],
  ])('%s', async (t, re) => {
    expect((await rulesReader().read(t, { engineerFirstName: 'Gary' })).summary).toMatch(re);
  });
});
