import { describe, expect, it } from 'vitest';
import { backTo, docBack, PLACES, withFrom } from '@/app/(engineer)/inbox/back';

describe('back links go where you came from', () => {
  it('uses the place you came from when it is known', () => {
    expect(backTo('invoices', 'paperwork')).toEqual({ href: '/inbox/invoices', label: 'Invoices' });
    expect(backTo('records', 'paperwork')).toEqual({ href: '/inbox/certificates', label: 'Gas safety records' });
    expect(backTo('sent', 'paperwork')).toEqual({ href: '/inbox/documents', label: 'Everything you’ve sent' });
  });

  it('falls back when you came from nowhere known (or a made-up value)', () => {
    expect(backTo(undefined, 'paperwork')).toEqual(PLACES.paperwork);
    expect(backTo('https://evil.example', 'paperwork')).toEqual(PLACES.paperwork);
    expect(backTo('constructor', 'paperwork')).toEqual(PLACES.paperwork);
  });

  it('page names match the rows you tap', () => {
    expect(PLACES.invoices.label).toBe('Invoices');
    expect(PLACES.records.label).toBe('Gas safety records');
    expect(PLACES.sent.label).toBe('Everything you’ve sent');
    expect(PLACES.customers.label).toBe('Customers and landlords');
    expect(PLACES.settings).toEqual({ href: '/inbox/more', label: 'Settings' });
  });

  it('adds from= to a link only for known places', () => {
    expect(withFrom('/inbox/invoices/new', 'invoices')).toBe('/inbox/invoices/new?from=invoices');
    expect(withFrom('/inbox/invoices/new?customer=c1', 'records')).toBe('/inbox/invoices/new?customer=c1&from=records');
    expect(withFrom('/inbox/invoices/new', undefined)).toBe('/inbox/invoices/new');
    expect(withFrom('/inbox/invoices/new', 'nope')).toBe('/inbox/invoices/new');
  });

  it('a sent document goes back to its own list unless opened from Everything you’ve sent', () => {
    const on = { invoices: true, certificates: true };
    expect(docBack('invoice', undefined, on)).toEqual(PLACES.invoices);
    expect(docBack('gas_safety_record', undefined, on)).toEqual(PLACES.records);
    expect(docBack('service_record', undefined, on)).toEqual(PLACES.records);
    expect(docBack('warning_notice', undefined, on)).toEqual(PLACES.records);
    expect(docBack('invoice', 'sent', on)).toEqual(PLACES.sent);
    expect(docBack('invoice', undefined, { invoices: false, certificates: true })).toEqual(PLACES.sent);
    expect(docBack('gas_safety_record', undefined, { invoices: true, certificates: false })).toEqual(PLACES.sent);
  });
});
