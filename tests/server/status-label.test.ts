import { describe, it, expect } from 'vitest';
import { statusLabel } from '@/domain/availability';
import { DEFAULT_SETTINGS, type EngineerSettings } from '@/domain/types';

const s = (over: Partial<EngineerSettings> = {}): EngineerSettings => ({ ...DEFAULT_SETTINGS, ...over });
const END_WED = '2026-12-03T00:00:00.000Z';

describe('statusLabel (what Gary sees at the top of his inbox)', () => {
  it.each([
    ['in hours', '2026-12-02T16:00:00Z', s(), 'Calls ring you until 7pm', 'ringing'],
    ['before hours', '2026-12-02T10:00:00Z', s(), 'Calls ring you from 3pm', 'answerphone'],
    ['after hours', '2026-12-02T20:00:00Z', s(), 'Calls ring you tomorrow from 3pm', 'answerphone'],
    ['weekend', '2026-12-05T10:00:00Z', s(), 'Calls ring you Monday from 3pm', 'answerphone'],
    ['busy', '2026-12-02T16:00:00Z', s({ override: { mode: 'busy', until: END_WED } }), 'Until midnight – you turned it on', 'answerphone'],
    ['free', '2026-12-02T10:00:00Z', s({ override: { mode: 'free', until: END_WED } }), 'Until midnight – you turned it off', 'ringing'],
    ['away', '2026-12-02T10:00:00Z', s({ away: { until: '2026-12-08' } }), 'Away until Tue 8 Dec', 'away'],
    ['ring-through off', '2026-12-02T16:00:00Z', s({ ringThrough: false }), 'All calls go to the answerphone (ringing is off in Hours)', 'answerphone'],
    ['no hours', '2026-12-02T16:00:00Z', s({ answeringHours: [] }), 'No hours set', 'answerphone'],
  ])('%s', (_name, now, settings, text, tone) => {
    expect(statusLabel(new Date(now), settings)).toEqual({ text, tone });
  });
});
