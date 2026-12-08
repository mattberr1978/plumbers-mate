import { describe, expect, it } from 'vitest';
import { groupInbox, type GroupItem } from '@/domain/inbox-groups';

let n = 0;
const item = (over: Partial<GroupItem> = {}): GroupItem => ({ id: `e${++n}`, flags: [], bigJob: false, faultNoHeat: false, createdAt: new Date(Date.UTC(2026, 11, 1, 9, n)), ...over });

describe('groupInbox (N2: what to do first)', () => {
  it('puts gas smells first, then vulnerable people, then no heat, under Urgent – call first', () => {
    const noHeat = item({ flags: ['no_heat'] });
    const vuln = item({ flags: ['no_heat', 'vulnerable'] });
    const gas = item({ flags: ['gas_smell'] });
    const groups = groupInbox([noHeat, vuln, gas]);
    expect(groups.map((g) => g.key)).toEqual(['urgent']);
    expect(groups[0].title).toBe('Urgent – call first');
    expect(groups[0].items.map((i) => i.id)).toEqual([gas.id, vuln.id, noHeat.id]);
  });

  it('counts a lockout fault code as no heat', () => {
    const lockout = item({ faultNoHeat: true });
    expect(groupInbox([lockout])[0].key).toBe('urgent');
  });

  it('groups in order Urgent, Big jobs, To call back, Waiting on them and hides empty groups', () => {
    const plumbing = item();
    const install = item({ bigJob: true });
    const waiting = item({ waiting: true });
    const gas = item({ flags: ['gas_smell'] });
    const groups = groupInbox([plumbing, install, waiting, gas]);
    expect(groups.map((g) => [g.key, g.title, g.items.map((i) => i.id)])).toEqual([
      ['urgent', 'Urgent – call first', [gas.id]],
      ['big', 'Big jobs', [install.id]],
      ['callBack', 'To call back', [plumbing.id]],
      ['waiting', 'Waiting on them', [waiting.id]],
    ]);
    expect(groupInbox([plumbing]).map((g) => g.key)).toEqual(['callBack']);
    expect(groupInbox([])).toEqual([]);
  });

  it('keeps a gas smell under Urgent even when it is waiting or a big job', () => {
    const gas = item({ flags: ['gas_smell'], bigJob: true, waiting: true });
    expect(groupInbox([gas]).map((g) => g.key)).toEqual(['urgent']);
  });

  it('lists To call back oldest first', () => {
    const older = item({ createdAt: new Date('2026-12-01T09:00:00Z') });
    const newer = item({ createdAt: new Date('2026-12-03T09:00:00Z') });
    expect(groupInbox([newer, older])[0].items.map((i) => i.id)).toEqual([older.id, newer.id]);
  });

  it('keeps the order it was given inside Big jobs and Urgent ties', () => {
    const a = item({ bigJob: true, createdAt: new Date('2026-12-03T09:00:00Z') });
    const b = item({ bigJob: true, createdAt: new Date('2026-12-01T09:00:00Z') });
    expect(groupInbox([a, b])[0].items.map((i) => i.id)).toEqual([a.id, b.id]);
  });
});
