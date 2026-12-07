import { describe, it, expect } from 'vitest';
import { guestLinkLive, guestStatus, streetAndPostcode, TRADES } from '@/domain/guests';

describe('job guests (L1)', () => {
  it('a link is live until revoked, or 30 days after the job is done', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    expect(guestLinkLive({ revokedAt: null }, null, now)).toBe(true);
    expect(guestLinkLive({ revokedAt: new Date('2026-12-06') }, null, now)).toBe(false);
    expect(guestLinkLive({ revokedAt: null }, new Date('2026-11-08T10:00:00Z'), now)).toBe(true);
    expect(guestLinkLive({ revokedAt: null }, new Date('2026-11-06T10:00:00Z'), now)).toBe(false);
  });

  it('shows the guest the street and postcode only', () => {
    expect(streetAndPostcode('Flat 2, 4 Elm Road, Lee, London', 'SE12 9XX')).toBe('4 Elm Road, SE12 9XX');
    expect(streetAndPostcode(null, 'SE12 9XX')).toBe('SE12 9XX');
    expect(streetAndPostcode('Rose Cottage, Lee', null)).toBe('Rose Cottage');
    expect(streetAndPostcode(null, null)).toBe('');
  });

  it('has the usual trades', () => {
    expect(TRADES).toContain('Builder');
    expect(TRADES).toContain('Other');
  });

  it('says where each guest is up to', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    expect(guestStatus({ doneAt: null }, null, now)).toBe('Invited');
    expect(guestStatus({ doneAt: null }, new Date('2026-12-07T10:00:00Z'), now)).toBe('Updated 2h ago');
    expect(guestStatus({ doneAt: null }, new Date('2026-12-07T11:50:00Z'), now)).toBe('Updated 10m ago');
    expect(guestStatus({ doneAt: null }, new Date('2026-12-04T12:00:00Z'), now)).toBe('Updated 3d ago');
    expect(guestStatus({ doneAt: new Date('2026-12-07T11:00:00Z') }, new Date('2026-12-07T11:00:00Z'), now)).toBe('Done ✓');
  });
});
