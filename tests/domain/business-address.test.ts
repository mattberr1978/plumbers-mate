import { describe, it, expect } from 'vitest';
import { BusinessDetailsSchema, demoBusinessDetails, withAddressFromBoxes } from '@/domain/business';

describe('business address in boxes (C8)', () => {
  it('builds the printed address from the four boxes', () => {
    const out = withAddressFromBoxes({ tradingName: 'X', addressLine1: '1 Demo Street', addressLine2: '', addressTown: 'London', addressPostcode: 'SE12 0AA' });
    expect(out.address).toBe('1 Demo Street, London, SE12 0AA');
  });
  it('leaves an older one-line address alone when there are no boxes', () => {
    expect(withAddressFromBoxes({ address: '1 Demo Street, London' }).address).toBe('1 Demo Street, London');
  });
  it('empty boxes still mean “add your business address”', () => {
    const r = BusinessDetailsSchema.safeParse({ ...demoBusinessDetails(), ...withAddressFromBoxes({ addressLine1: '', addressLine2: '', addressTown: '', addressPostcode: '' }) });
    expect(r.success).toBe(false);
  });
  it('the demo details have the boxes and print the same address as before', () => {
    const d = demoBusinessDetails();
    expect(withAddressFromBoxes(d).address).toBe(d.address);
    expect(BusinessDetailsSchema.parse(d)).toMatchObject({ addressLine1: '1 Demo Street', addressPostcode: 'SE12 0AA' });
  });
});
