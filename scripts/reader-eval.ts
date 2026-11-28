/**
 * Scores the voicemail reader against data/demo-enquiries.json (hand-labelled examples).
 * Uses Claude when ANTHROPIC_API_KEY is set, otherwise the built-in rules.
 *   npx tsx scripts/reader-eval.ts [--file data/reader-holdout.json] [--out report.md] [--min 90]
 *   --min: exit with an error if any field scores below this percentage (used by CI).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { rulesReader } from '../src/providers/reader/rules';
import { claudeReader } from '../src/providers/reader/claude';
import type { Reading } from '../src/providers/types';

interface Example { id: string; source: string; text: string; name?: string; postcode?: string; expect: Partial<Reading> & { jobType?: string } }

const FIELDS = ['customerName', 'address', 'postcode', 'boilerMake', 'flags'] as const;
type Field = (typeof FIELDS)[number];

const norm = (v: unknown) => (Array.isArray(v) ? [...v].sort().join(',') : (v ?? '').toString().trim().toLowerCase());

async function main() {
  const fileIdx = process.argv.indexOf('--file');
  const file = fileIdx > 0 ? process.argv[fileIdx + 1] : 'data/demo-enquiries.json';
  const examples: Example[] = JSON.parse(readFileSync(file, 'utf8'));
  const reader = process.env.ANTHROPIC_API_KEY
    ? claudeReader({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', fallback: rulesReader() })
    : rulesReader();

  const score: Record<Field, number> = { customerName: 0, address: 0, postcode: 0, boilerMake: 0, flags: 0 };
  let summaries = 0;
  const rows: string[] = [];
  const misses: string[] = [];
  for (const ex of examples) {
    const r = await reader.read(ex.text, { engineerFirstName: 'Gary' });
    // Website enquiries come with a typed name and postcode; the reader only reads the message.
    const got: Reading = ex.source === 'web_form' ? { ...r, customerName: ex.name ?? r.customerName, postcode: ex.postcode ?? r.postcode } : r;
    const marks = FIELDS.map((f) => {
      const ok = norm(got[f]) === norm(ex.expect[f] ?? (f === 'flags' ? [] : null));
      if (ok) score[f]++;
      else misses.push(`| ${ex.id} | ${f} | ${JSON.stringify(ex.expect[f] ?? null)} | ${JSON.stringify(got[f])} |`);
      return ok ? '✓' : '✗';
    });
    if (got.summary) summaries++;
    rows.push(`| ${ex.id} | ${ex.source} | ${marks.join(' | ')} | ${got.customerName ?? '–'} | ${got.summary ?? '–'} |`);
  }
  const n = examples.length;
  const pct = (x: number) => `${Math.round((100 * x) / n)}%`;
  const report = [
    `# Voicemail reader – ${reader.name} – ${n} examples`,
    '',
    '| Field | Correct |',
    '|---|---|',
    ...FIELDS.map((f) => `| ${f} | ${score[f]}/${n} (${pct(score[f])}) |`),
    `| summary written | ${summaries}/${n} (${pct(summaries)}) |`,
    '',
    '## Every example',
    '| id | source | name | address | postcode | boiler | flags | name read | summary |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    '## Misses',
    '| id | field | expected | got |',
    '|---|---|---|---|',
    ...misses,
  ].join('\n');
  const outIdx = process.argv.indexOf('--out');
  if (outIdx > 0) writeFileSync(process.argv[outIdx + 1], report);
  console.log(report.split('## Every example')[0]);
  console.log(`${misses.length} misses`);
  const minIdx = process.argv.indexOf('--min');
  if (minIdx > 0) {
    const min = Number(process.argv[minIdx + 1]);
    const low = [...FIELDS.map((f) => [f, score[f]] as const), ['summary written', summaries] as const].filter(([, s]) => (100 * s) / n < min);
    if (low.length) {
      console.error(`Below ${min}%: ${low.map(([f]) => f).join(', ')}`);
      process.exit(1);
    }
  }
}

main();
