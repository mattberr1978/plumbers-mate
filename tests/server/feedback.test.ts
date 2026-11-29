import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addFeedback, listFeedback, latestAnswers, QUESTIONS, FeedbackInputSchema, isExportAuthorized } from '@/server/feedback';

let file: string;
beforeEach(() => { file = path.join(mkdtempSync(path.join(tmpdir(), 'fb-')), 'feedback', 'feedback.jsonl'); });
const gary = { id: '11111111-1111-1111-1111-111111111111', businessName: 'Gary Gas' };

describe('Gary\'s questions and ideas', () => {
  it('has a list of questions, each saying what it decides', () => {
    expect(QUESTIONS.length).toBeGreaterThan(10);
    for (const q of QUESTIONS) {
      expect(q.id).toMatch(/^[a-z0-9-]+$/);
      expect(q.question.length).toBeGreaterThan(10);
      expect(q.why.length).toBeGreaterThan(10);
      if (q.type === 'choice') expect(q.options!.length).toBeGreaterThan(1);
    }
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
  });

  it('saves answers and ideas, newest first, and keeps the latest answer per question', async () => {
    await addFeedback(gary, { kind: 'answer', questionId: 'payment', text: 'Bank transfer' }, file, new Date('2026-12-01T10:00:00Z'));
    await addFeedback(gary, { kind: 'idea', text: 'Can it remind me to buy filters?' }, file, new Date('2026-12-01T11:00:00Z'));
    await addFeedback(gary, { kind: 'answer', questionId: 'payment', text: 'A mix' }, file, new Date('2026-12-02T09:00:00Z'));
    const all = await listFeedback(file);
    expect(all.map((f) => f.text)).toEqual(['A mix', 'Can it remind me to buy filters?', 'Bank transfer']);
    expect(all[0]).toMatchObject({ engineerId: gary.id, engineerName: 'Gary Gas', kind: 'answer', questionId: 'payment' });
    expect(all[0].id).toMatch(/^fb_/);
    expect((await latestAnswers(gary.id, file)).get('payment')?.text).toBe('A mix');
  });

  it('only keeps answers for one engineer to that engineer', async () => {
    await addFeedback(gary, { kind: 'answer', questionId: 'payment', text: 'Bank transfer' }, file);
    expect((await latestAnswers('22222222-2222-2222-2222-222222222222', file)).size).toBe(0);
  });

  it('returns nothing before anything is saved', async () => {
    expect(await listFeedback(file)).toEqual([]);
  });

  it('rejects empty text, unknown questions, answers outside the choices and very long text', () => {
    expect(FeedbackInputSchema.safeParse({ kind: 'idea', text: '   ' }).success).toBe(false);
    expect(FeedbackInputSchema.safeParse({ kind: 'answer', questionId: 'nope', text: 'x' }).success).toBe(false);
    expect(FeedbackInputSchema.safeParse({ kind: 'answer', questionId: 'payment', text: 'Maybe' }).success).toBe(false);
    expect(FeedbackInputSchema.safeParse({ kind: 'idea', text: 'x'.repeat(2001) }).success).toBe(false);
    expect(FeedbackInputSchema.safeParse({ kind: 'answer', questionId: 'job-lengths', text: 'service 1 hour' }).success).toBe(true);
    expect(FeedbackInputSchema.safeParse({ kind: 'answer', questionId: 'payment', text: 'Bank transfer' }).success).toBe(true);
  });

  it('only lets the agents export feedback with the right token, and never when no token is set', () => {
    expect(isExportAuthorized('Bearer s3cret-token-value', 's3cret-token-value')).toBe(true);
    expect(isExportAuthorized('Bearer wrong', 's3cret-token-value')).toBe(false);
    expect(isExportAuthorized(null, 's3cret-token-value')).toBe(false);
    expect(isExportAuthorized('Bearer ', '')).toBe(false);
    expect(isExportAuthorized('Bearer anything', undefined)).toBe(false);
  });
});

import { FEATURES } from '@/domain/features';
import { GET } from '@/app/api/feedback/export/route';

describe('feedback switch and export', () => {
  it('is a feature: on in the demo, off for real engineers until switched on', () => {
    expect(FEATURES.feedback).toMatchObject({ demo: true, live: false });
  });

  it('the export hides itself without the right token', async () => {
    const before = process.env.FEEDBACK_EXPORT_TOKEN;
    try {
      delete process.env.FEEDBACK_EXPORT_TOKEN;
      expect((await GET(new Request('http://x/api/feedback/export', { headers: { authorization: 'Bearer anything' } }))).status).toBe(404);
      process.env.FEEDBACK_EXPORT_TOKEN = 'a-long-export-token-for-tests';
      expect((await GET(new Request('http://x/api/feedback/export', { headers: { authorization: 'Bearer nope' } }))).status).toBe(404);
      const ok = await GET(new Request('http://x/api/feedback/export', { headers: { authorization: 'Bearer a-long-export-token-for-tests' } }));
      expect(ok.status).toBe(200);
      const body = await ok.json();
      expect(body.questions.length).toBe(QUESTIONS.length);
      expect(Array.isArray(body.feedback)).toBe(true);
    } finally {
      if (before === undefined) delete process.env.FEEDBACK_EXPORT_TOKEN; else process.env.FEEDBACK_EXPORT_TOKEN = before;
    }
  });
});
