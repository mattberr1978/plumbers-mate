import { readSurveyText } from '@/domain/survey';
import type { SurveyReader } from '../types';

/** Demo and tests: reads labelled text (`Order no:`, `Address:`, `Works:` …). Photos can't be read without the AI. */
export function fakeSurveyReader(): SurveyReader {
  return {
    name: 'fake',
    async read(input) {
      return readSurveyText(input.text ?? '');
    },
  };
}
