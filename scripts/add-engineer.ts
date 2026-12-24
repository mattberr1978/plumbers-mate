/**
 * Add a real engineer to the LIVE copy, from Matt's laptop:
 *
 *   npm run add-engineer -- --url https://plumbers-mate-live.onrender.com
 *
 * Asks for anything not given as a flag (--business-name, --first-name, --mobile, --business-number,
 * --postcode, --gas-safe, --hours) and for the admin password (or reads ADMIN_PASSWORD from your
 * shell). Nothing is saved in the repo: the details go straight to the live app over HTTPS, so the
 * live database is only ever opened by the running app.
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseNewEngineer, type NewEngineerField, type NewEngineerInput } from '../src/domain/new-engineer';

export const QUESTIONS: { field: NewEngineerField; flag: string; ask: string }[] = [
  { field: 'businessName', flag: 'business-name', ask: 'Business name (e.g. Dave Heating)' },
  { field: 'ownerFirstName', flag: 'first-name', ask: 'Engineer’s first name' },
  { field: 'mobile', flag: 'mobile', ask: 'Engineer’s own mobile – log-in codes go here' },
  { field: 'businessNumber', flag: 'business-number', ask: 'Business number customers ring (the Twilio number)' },
  { field: 'basePostcode', flag: 'postcode', ask: 'Base postcode' },
  { field: 'gasSafeNumber', flag: 'gas-safe', ask: 'Gas Safe number' },
  { field: 'hours', flag: 'hours', ask: 'Hours he answers himself, e.g. Mon-Fri 15:00-19:00 (blank = that)' },
];

/** Read the flags into an input; anything missing is asked for. */
export function inputFromArgs(argv: string[]): { url?: string; input: NewEngineerInput } {
  const options = Object.fromEntries([['url', { type: 'string' as const }], ...QUESTIONS.map((q) => [q.flag, { type: 'string' as const }])]);
  const { values } = parseArgs({ args: argv, options, strict: true });
  const v = values as Record<string, string | undefined>;
  const input: NewEngineerInput = {};
  for (const q of QUESTIONS) if (v[q.flag] !== undefined) input[q.field] = v[q.flag];
  return { url: v.url, input };
}

export async function askHidden(question: string): Promise<string> {
  let muted = false;
  const out = new Writable({ write(chunk, _enc, cb) { if (!muted) process.stdout.write(chunk); cb(); } });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  const pending = rl.question(question);
  muted = true;
  const answer = await pending;
  rl.close();
  process.stdout.write('\n');
  return answer;
}

async function main() {
  const { url: givenUrl, input } = inputFromArgs(process.argv.slice(2));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const url = (givenUrl ?? (await rl.question('Live app address (e.g. https://plumbers-mate-live.onrender.com): '))).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(url)) throw new Error('The address must start with https://');

  // Ask for each missing answer, and again for any that don't make sense.
  for (;;) {
    for (const q of QUESTIONS) if (input[q.field] === undefined) input[q.field] = await rl.question(`${q.ask}: `);
    const r = parseNewEngineer(input);
    if (r.ok) break;
    for (const [field, msg] of Object.entries(r.errors)) {
      console.log(`  ✗ ${msg}`);
      delete input[field as NewEngineerField];
    }
  }
  rl.close();

  const password = process.env.ADMIN_PASSWORD || (await askHidden('Admin password for the live copy: '));
  const res = await fetch(`${url}/api/admin/engineers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`matt:${password}`).toString('base64')}` },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as { errors?: Record<string, string>; error?: string; businessName?: string; login?: string; website?: string };
  if (res.status === 201) {
    console.log(`\n✓ Added ${body.businessName}.`);
    console.log(`  Log in: ${body.login} (a code is texted to his mobile)`);
    console.log(`  Website: ${body.website}`);
    console.log(`  Next: switch on his features at ${url}/admin/features (see docs/runbook.md).`);
    return;
  }
  console.error(`\n✗ Not added (${res.status}): ${body.error ?? Object.values(body.errors ?? {}).join(' ')}`);
  process.exitCode = 1;
}

if (process.argv[1]?.endsWith('add-engineer.ts')) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
