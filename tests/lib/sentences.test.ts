import { describe, it, expect } from 'vitest';
import { sentences } from '@/app/admin/sim/browser-voice';

describe('sentences', () => {
  it('splits long prompts into short utterances', () => {
    expect(sentences(['Thanks for calling Gary Gas. If you smell gas, hang up and call 0800 111 999 now. Press 1 for no heating.']))
      .toEqual(['Thanks for calling Gary Gas.', 'If you smell gas, hang up and call 0800 111 999 now.', 'Press 1 for no heating.']);
  });
  it('keeps text without punctuation', () => {
    expect(sentences(['press any key to take it'])).toEqual(['press any key to take it']);
  });
});
