import type { SurveyReader } from '../types';
import { fakeSurveyReader } from './fake';
import { anthropicSurveyReader } from './anthropic';

/** The AI reader only when ANTHROPIC_API_KEY is set; otherwise the rules-based one. Gary always checks the result. */
export function pickSurveyReader(env: Record<string, string | undefined>): SurveyReader {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return fakeSurveyReader();
  return anthropicSurveyReader({ apiKey: key, model: env.ANTHROPIC_SURVEY_MODEL || 'claude-sonnet-5-5' });
}
