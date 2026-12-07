import type { Advisor } from './types';
import { fakeAdvisor } from './fake';
import { anthropicAdvisor } from './anthropic';

export type { Advisor, AdvisorInput } from './types';
export { fakeAdvisor, COMMON_CAUSES } from './fake';

/** Rules in the demo and tests; Claude only when Matt adds ANTHROPIC_API_KEY in Render. */
export function createAdvisor(): Advisor {
  const key = process.env.ANTHROPIC_API_KEY;
  return key
    ? anthropicAdvisor({ apiKey: key, model: process.env.ANTHROPIC_ADVISOR_MODEL || process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', fallback: fakeAdvisor() })
    : fakeAdvisor();
}
