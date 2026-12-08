import { describe, expect, it } from 'vitest';
import { withHardLimit } from '@/providers/hard-limit';

describe('hard limit on AI calls', () => {
  it('answers with the fallback when the call stalls', async () => {
    const t0 = Date.now();
    expect(await withHardLimit(() => new Promise<string>(() => {}), 100, async () => 'rules', 'test')).toBe('rules');
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await withHardLimit(async () => 'ai', 100, async () => 'rules', 'test')).toBe('ai');
  });
});
