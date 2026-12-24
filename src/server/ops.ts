/**
 * The app's own notes about how it's running: when each timer last tapped it, when Matt was last alerted, and a
 * count of server errors. One small file on the disk (DATA_DIR/ops/status.json), so it still works when the
 * database doesn't. Never any personal data: errors keep their kind, code and page pattern, never their message.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataPath } from '@/config';

export interface ErrorCount { kind: string; where: string; count: number; first: string; last: string }
export interface OpsState {
  /** When these notes began: "never backed up" only counts as late once the app has been going a while. */
  since: string;
  timers: Record<string, string>;
  /** London date of the last alert text – one a day at most. */
  lastAlertDay: string | null;
  errors: ErrorCount[];
}
const MAX_ERRORS = 50;

// Next bundles pages, routes and instrumentation separately, so what they share has to hang off globalThis.
const g = globalThis as unknown as { __pmOps?: Map<string, { state: OpsState; saving: Promise<void> | null; dirty: boolean }> };

function store() {
  const dir = dataPath('ops');
  const all = (g.__pmOps ??= new Map());
  let s = all.get(dir);
  if (!s) {
    const state: OpsState = { since: new Date().toISOString(), timers: {}, lastAlertDay: null, errors: [] };
    try { Object.assign(state, JSON.parse(readFileSync(path.join(dir, 'status.json'), 'utf8'))); } catch { /* first run, or unreadable: start again */ }
    s = { state, saving: null, dirty: false };
    all.set(dir, s);
  }
  return { s, dir };
}

export const opsState = (): OpsState => store().s.state;

/** Change the notes and save them (whole file, then renamed into place). A full disk never breaks the app. */
export function updateOps(change: (s: OpsState) => void): Promise<void> {
  const { s, dir } = store();
  change(s.state);
  s.dirty = true;
  s.saving ??= (async () => {
    try {
      while (s.dirty) {
        s.dirty = false;
        mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'status.json');
        await writeFile(`${file}.new`, JSON.stringify(s.state), { mode: 0o600 });
        await rename(`${file}.new`, file);
      }
    } catch (e) {
      console.error('Could not save the running notes:', (e as NodeJS.ErrnoException).code ?? 'error');
    } finally { s.saving = null; }
  })();
  return s.saving;
}

export const timerRan = (job: string, now = new Date()) => updateOps((s) => { s.timers[job] = now.toISOString(); });

const plain = (v: unknown, ok: RegExp) => (typeof v === 'string' && ok.test(v) ? v : null);

/** Count a server error. `where` must be a page pattern like /inbox/[id], never the real address. */
export function recordError(err: unknown, where: string, now = new Date()): Promise<void> {
  const e = (err ?? {}) as { name?: unknown; code?: unknown; cause?: { code?: unknown } };
  const code = plain(e.code, /^[A-Z0-9_]{2,40}$/) ?? plain(e.cause?.code, /^[A-Z0-9_]{2,40}$/);
  const kind = [plain(e.name, /^[A-Za-z]{1,40}$/) ?? 'Error', code].filter(Boolean).join(' ');
  return updateOps((s) => {
    const at = now.toISOString();
    const found = s.errors.find((x) => x.kind === kind && x.where === where);
    if (found) { found.count++; found.last = at; } else s.errors.push({ kind, where, count: 1, first: at, last: at });
    s.errors.sort((a, b) => b.last.localeCompare(a.last)).splice(MAX_ERRORS);
  });
}
