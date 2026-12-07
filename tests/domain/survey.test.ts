import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMaterial, parseQty, readSurveyText, splitOrders, materialLine } from '@/domain/survey';

const demo = (f: string) => readFileSync(`data/demo-surveys/${f}`, 'utf8');

describe('parseQty', () => {
  it.each([
    ['2no', 2, null],
    ['2 no.', 2, null],
    ['x3', 3, null],
    ['3x', 3, null],
    ['1 pack', 1, 'pack'],
    ['3 lengths', 3, 'lengths'],
    ['4', 4, null],
    ['some', null, null],
    ['', null, null],
  ])('%s', (raw, qty, unit) => {
    expect(parseQty(raw)).toEqual({ qty, unit });
  });
});

describe('parseMaterial', () => {
  it('reads quantity, item and product code', () => {
    expect(parseMaterial('- 1 x Grundfos UPS2 pump (UPS2-15-60)')).toEqual({ item: 'Grundfos UPS2 pump', qty: 1, unit: null, code: 'UPS2-15-60', raw: '1 x Grundfos UPS2 pump (UPS2-15-60)' });
    expect(parseMaterial('2no 22mm pump valves')).toMatchObject({ item: '22mm pump valves', qty: 2, unit: null, code: null });
    expect(parseMaterial('1 pack PTFE tape')).toMatchObject({ item: 'PTFE tape', qty: 1, unit: 'pack' });
    expect(parseMaterial('Inhibitor x1')).toMatchObject({ item: 'Inhibitor', qty: 1 });
    expect(parseMaterial('Copper pipe – 3 lengths')).toMatchObject({ item: 'Copper pipe', qty: 3, unit: 'lengths' });
  });

  it('anything unclear keeps the original words', () => {
    expect(parseMaterial('15mm copper pipe, some')).toEqual({ item: '15mm copper pipe, some', qty: null, unit: null, code: null, raw: '15mm copper pipe, some' });
  });

  it('round-trips through the one-line form used on the review screen', () => {
    const m = parseMaterial('1 x Grundfos UPS2 pump (UPS2-15-60)')!;
    expect(materialLine(m)).toBe('1 x Grundfos UPS2 pump (UPS2-15-60)');
    expect(parseMaterial(materialLine(m))).toEqual(m);
    expect(materialLine(parseMaterial('1 pack PTFE tape')!)).toBe('1 pack PTFE tape');
  });

  it('a blank line or "none" is not a material', () => {
    expect(parseMaterial('  ')).toBeNull();
    expect(parseMaterial('- none')).toBeNull();
  });
});

describe('reading a works order', () => {
  it('reads the Lewisham Lettings order', () => {
    const [o] = readSurveyText(demo('lewisham-lettings-order.txt'));
    expect(o).toMatchObject({
      client: 'Lewisham Lettings Ltd', orderRef: 'LL-20418', address: 'Flat 2, 14 Elm Road, London', postcode: 'SE13 5AB',
      tenantName: 'Ms Jo Adeyemi', tenantPhone: '07700 900418', targetDate: '2026-12-18', priority: 'urgent',
    });
    expect(o.works).toHaveLength(3);
    expect(o.works[0]).toBe('Heating pump noisy and intermittent – replace pump');
    expect(o.materials).toHaveLength(4);
    expect(o.materials[0]).toMatchObject({ item: 'Grundfos UPS2 pump', qty: 1, code: 'UPS2-15-60' });
  });

  it('reads the Riverside Homes survey (separate tenant phone line, ISO date)', () => {
    const [o] = readSurveyText(demo('riverside-homes-survey.txt'));
    expect(o).toMatchObject({ client: 'Riverside Homes HA', orderRef: 'RH-7731', postcode: 'SE8 3QT', tenantName: 'Mr Tom Price', tenantPhone: '020 7946 0731', targetDate: '2027-01-15', priority: 'routine' });
    expect(o.works).toHaveLength(2);
    expect(o.materials.map((m) => m.qty)).toEqual([2, 2, 1]);
  });

  it('two orders in one document give two results, both with the client', () => {
    const text = demo('two-orders.txt');
    expect(splitOrders(text)).toHaveLength(2);
    const orders = readSurveyText(text);
    expect(orders.map((o) => o.orderRef)).toEqual(['LL-20431', 'LL-20432']);
    expect(orders.map((o) => o.client)).toEqual(['Lewisham Lettings Ltd', 'Lewisham Lettings Ltd']);
    expect(orders[0].priority).toBe('emergency');
    expect(orders[1].materials).toEqual([]);
    expect(orders[1].targetDate).toBe('2027-01-08');
  });

  it('text with none of the labels reads as nothing (Gary fills it in by hand)', () => {
    expect(readSurveyText('Hi Gary, can you pop round next week? Thanks')).toEqual([]);
    expect(readSurveyText('')).toEqual([]);
  });

  it('an impossible date is left blank rather than guessed', () => {
    const [o] = readSurveyText('Order no: X-1\nAddress: 1 High St, London SE12 8AA\nTarget date: 31/02/2027');
    expect(o.targetDate).toBeNull();
  });
});
