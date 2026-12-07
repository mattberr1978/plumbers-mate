import type { Cause, ChangeId, FactId, TestResult } from '@/domain/kt';

/**
 * What the fault finder's Advisor is told: the job's facts only. Never the customer's name, phone
 * number or address – build it with advisorInput() in src/server/fault-finder.ts, which scrubs them.
 */
export interface AdvisorInput {
  makeModel: string | null;
  faultCode: string | null;
  codeMeaning: string | null;
  statement: string;
  facts: Partial<Record<FactId, string>>;
  changes: ChangeId[];
  /** What Z1 (troubleshooting by phone) already ruled out. */
  ruledOut: string[];
  tests: Record<string, TestResult>;
  /** Causes Gary confirmed before on this make and model, with how many times. */
  history: { cause: string; times: number }[];
}

/** Suggests likely causes for a fault. Fake (rules) in the demo and tests; Anthropic when a key is set. */
export interface Advisor {
  name: string;
  causes(input: AdvisorInput): Promise<Cause[]>;
}
