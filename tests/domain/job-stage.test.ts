import { describe, expect, it } from 'vitest';
import { jobStage, nextAction, stepIndex, type NextContext } from '@/domain/job-stage';

const now = new Date('2026-12-08T12:00:00Z');
const open = { status: 'open' };
const later = { startAt: new Date('2026-12-09T09:00:00Z'), onMyWayAt: null };
const ctx = (over: Partial<NextContext> = {}): NextContext => ({
  id: 'e1', gasLocked: false, today: false, onMyWayOn: true, directions: 'https://maps.example/x',
  paperworkOn: true, certificatesOn: true, invoicesOn: true, invoiceId: null, customerId: 'c1', ...over,
});

describe('jobStage (N2: where the job is up to)', () => {
  it('new until it is booked', () => {
    expect(jobStage(open, null, [], now)).toBe('new');
    expect(jobStage(open, later, [], now)).toBe('booked');
  });
  it('on site after On my way, once the booked time comes, or when paperwork is started', () => {
    expect(jobStage(open, { ...later, onMyWayAt: now }, [], now)).toBe('onSite');
    expect(jobStage(open, { startAt: new Date('2026-12-08T11:00:00Z'), onMyWayAt: null }, [], now)).toBe('onSite');
    expect(jobStage(open, null, [{ type: 'gas_safety_record', status: 'draft' }], now)).toBe('onSite');
  });
  it('paperwork once a record is signed or an invoice sent; paid once the invoice is paid', () => {
    expect(jobStage(open, later, [{ type: 'gas_safety_record', status: 'sent' }], now)).toBe('paperwork');
    expect(jobStage(open, later, [{ type: 'invoice', status: 'sent' }], now)).toBe('paperwork');
    expect(jobStage(open, later, [{ type: 'gas_safety_record', status: 'sent' }, { type: 'invoice', status: 'paid' }], now)).toBe('paid');
  });
  it('ignores void documents', () => {
    expect(jobStage(open, null, [{ type: 'invoice', status: 'void' }], now)).toBe('new');
  });
  it('done once closed, whatever else', () => {
    expect(jobStage({ status: 'done' }, later, [], now)).toBe('done');
    expect(jobStage({ status: 'declined' }, null, [], now)).toBe('done');
  });
  it('lights the progress line up to the stage', () => {
    expect([stepIndex('new'), stepIndex('booked'), stepIndex('onSite'), stepIndex('paperwork'), stepIndex('paid'), stepIndex('done')]).toEqual([-1, 0, 1, 2, 3, 3]);
  });
});

describe('nextAction (one big button)', () => {
  it('a gas smell only ever gets Call now', () => {
    for (const s of ['new', 'booked', 'onSite', 'paperwork'] as const) expect(nextAction(s, ctx({ gasLocked: true }))).toEqual({ kind: 'call', label: 'Call now' });
  });
  it('new → Call back', () => {
    expect(nextAction('new', ctx())).toEqual({ kind: 'call', label: 'Call back' });
  });
  it('booked → On my way on the day, Directions before', () => {
    expect(nextAction('booked', ctx({ today: true }))).toEqual({ kind: 'onMyWay', label: 'On my way' });
    expect(nextAction('booked', ctx())).toMatchObject({ kind: 'link', label: 'Directions', external: true });
    expect(nextAction('booked', ctx({ today: true, onMyWayOn: false }))).toMatchObject({ label: 'Directions' });
  });
  it('on site → Start the paperwork, or Done with paperwork switched off', () => {
    expect(nextAction('onSite', ctx())).toEqual({ kind: 'link', label: 'Start the paperwork', href: '/inbox/e1/paperwork' });
    expect(nextAction('onSite', ctx({ paperworkOn: false }))).toEqual({ kind: 'done', label: 'Job complete' });
    expect(nextAction('onSite', ctx({ certificatesOn: false, invoicesOn: false }))).toEqual({ kind: 'done', label: 'Job complete' });
  });
  it('paperwork → Make the invoice pre-filled for the customer, or See the invoice once made', () => {
    expect(nextAction('paperwork', ctx())).toEqual({ kind: 'link', label: 'Make the invoice', href: '/inbox/invoices/new?customer=c1' });
    expect(nextAction('paperwork', ctx({ invoiceId: 'i1' }))).toEqual({ kind: 'link', label: 'See the invoice', href: '/inbox/invoices/i1' });
    expect(nextAction('paperwork', ctx({ invoicesOn: false }))).toEqual({ kind: 'done', label: 'Job complete' });
  });
  it('paid → Done; done → nothing more to do', () => {
    expect(nextAction('paid', ctx())).toEqual({ kind: 'done', label: 'Job complete' });
    expect(nextAction('done', ctx())).toEqual({ kind: 'none', label: 'All done ✓' });
  });
});

describe('docsForJob', () => {
  it('keeps only the saved customer’s documents made since the enquiry', async () => {
    const { docsForJob } = await import('@/domain/job-stage');
    const since = new Date('2026-12-01T00:00:00Z');
    const mine = { content: { customerId: 'c1' }, createdAt: new Date('2026-12-02T00:00:00Z') };
    const older = { content: { customerId: 'c1' }, createdAt: new Date('2026-11-02T00:00:00Z') };
    const other = { content: { customerId: 'c2' }, createdAt: new Date('2026-12-02T00:00:00Z') };
    expect(docsForJob([mine, older, other], 'c1', since)).toEqual([mine]);
    expect(docsForJob([mine], null, since)).toEqual([]);
  });
});
