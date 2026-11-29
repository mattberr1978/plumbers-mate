import { randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { dataPath } from '@/config';
import questions from '../../data/gary-questions.json';

/**
 * Gary's answers to our questions and his ideas. Kept in an append-only file next to (not inside) the
 * demo database, so they survive demo resets. The planner agent reads them weekly via
 * /api/feedback/export and folds them into docs/backlog.md.
 */
export interface Question {
  id: string;
  question: string;
  why: string;
  type: 'text' | 'choice';
  options?: string[];
  hint?: string;
  relatesTo: string[];
}
export const QUESTIONS = questions as Question[];

export interface Feedback {
  id: string;
  engineerId: string;
  engineerName: string;
  kind: 'answer' | 'idea';
  questionId?: string;
  question?: string;
  text: string;
  createdAt: string;
}

const text = z.string().trim().min(1, 'Type something first').max(2000, 'Please keep it under 2,000 characters');
export const FeedbackInputSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('idea'), text }),
    z.object({ kind: z.literal('answer'), questionId: z.string(), text }),
  ])
  .superRefine((v, ctx) => {
    if (v.kind !== 'answer') return;
    const q = QUESTIONS.find((x) => x.id === v.questionId);
    if (!q) ctx.addIssue({ code: 'custom', message: 'Unknown question', path: ['questionId'] });
    else if (q.type === 'choice' && !q.options!.includes(v.text)) ctx.addIssue({ code: 'custom', message: 'Pick one of the options', path: ['text'] });
  });
export type FeedbackInput = z.infer<typeof FeedbackInputSchema>;

const defaultFile = () => dataPath(path.join('feedback', 'feedback.jsonl'));

export async function addFeedback(
  eng: { id: string; businessName: string },
  input: FeedbackInput,
  file: string = defaultFile(),
  now: Date = new Date(),
): Promise<Feedback> {
  const v = FeedbackInputSchema.parse(input);
  const entry: Feedback = {
    id: `fb_${randomBytes(6).toString('hex')}`,
    engineerId: eng.id,
    engineerName: eng.businessName,
    kind: v.kind,
    ...(v.kind === 'answer' ? { questionId: v.questionId, question: QUESTIONS.find((q) => q.id === v.questionId)!.question } : {}),
    text: v.text,
    createdAt: now.toISOString(),
  };
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}

/** Everything, newest first. */
export async function listFeedback(file: string = defaultFile()): Promise<Feedback[]> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return [];
  }
  const out: Feedback[] = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as Feedback);
    } catch {
      // A half-written line (e.g. the server stopped mid-write) is skipped, not fatal.
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The newest answer to each question, for one engineer. */
export async function latestAnswers(engineerId: string, file: string = defaultFile()): Promise<Map<string, Feedback>> {
  const map = new Map<string, Feedback>();
  for (const f of await listFeedback(file)) {
    if (f.engineerId === engineerId && f.kind === 'answer' && f.questionId && !map.has(f.questionId)) map.set(f.questionId, f);
  }
  return map;
}

/** The agents' export needs `Authorization: Bearer <FEEDBACK_EXPORT_TOKEN>`. No token configured = no export. */
export function isExportAuthorized(header: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || !header?.startsWith('Bearer ')) return false;
  const given = Buffer.from(header.slice(7));
  const want = Buffer.from(expected);
  return given.length === want.length && timingSafeEqual(given, want);
}
