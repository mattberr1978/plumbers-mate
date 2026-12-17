import { describe, expect, it } from 'vitest';
import { againstPlate, gasRate, readingOf } from '@/domain/gas-rate';

describe('gas rate', () => {
  it('metric: 0.04 m³ in 1 minute → 2.4 m³/h, 25.8 kW gross, 23.3 kW net', () => {
    expect(gasRate('metric', 1234.5, 1234.54, 60)).toEqual({ used: 0.04, perHour: 2.4, grossKw: 25.8, netKw: 23.3 });
  });
  it('imperial: 1 ft³ in 45 seconds → 80 ft³/h, 24.4 kW gross', () => {
    expect(gasRate('imperial', 100, 101, 45)).toMatchObject({ perHour: 80, grossKw: 24.4, netKw: 22 });
  });
  it('nonsense readings or times → null', () => {
    expect(gasRate('metric', 10, 10, 60)).toBeNull(); // nothing used
    expect(gasRate('metric', 10, 9, 60)).toBeNull(); // went backwards
    expect(gasRate('metric', 10, 10.1, 3)).toBeNull(); // timer barely ran
  });
  it('reads what people type', () => {
    expect(readingOf(' 12 345,678 ')).toBe(12345.678);
    expect(readingOf('1234.5')).toBe(1234.5);
    expect(readingOf('12a')).toBeNull();
    expect(readingOf('')).toBeNull();
  });
  it('against the data plate: within 5% is fine, more is flagged', () => {
    expect(againstPlate(23.3, 24)).toEqual({ pct: -2.9, outside: false });
    expect(againstPlate(20, 24)).toEqual({ pct: -16.7, outside: true });
    expect(againstPlate(20, null)).toBeNull();
  });
});
