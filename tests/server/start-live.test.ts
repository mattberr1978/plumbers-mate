import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

let root: string; let data: string; let template: string;
const run = () =>
  spawnSync('sh', ['scripts/start-live.sh'], { env: { ...process.env, DATA_DIR: data, LIVE_TEMPLATE: template, LIVE_START_CHECK_ONLY: '1' }, encoding: 'utf8' });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'pm-live-'));
  data = path.join(root, 'disk');
  template = path.join(root, 'template');
  mkdirSync(path.join(template, 'pg'), { recursive: true });
  writeFileSync(path.join(template, 'pg', 'PG_VERSION'), '17\n');
  writeFileSync(path.join(template, 'pg', 'marker'), 'empty template');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('starting the live copy', () => {
  it('installs the empty database on the very first start', () => {
    expect(run().status).toBe(0);
    expect(readFileSync(path.join(data, 'pg', 'marker'), 'utf8')).toBe('empty template');
  });

  it('never touches a database that already exists', () => {
    mkdirSync(path.join(data, 'pg'), { recursive: true });
    writeFileSync(path.join(data, 'pg', 'PG_VERSION'), '17\n');
    writeFileSync(path.join(data, 'pg', 'marker'), 'real customers');
    expect(run().status).toBe(0);
    expect(readFileSync(path.join(data, 'pg', 'marker'), 'utf8')).toBe('real customers');
  });

  it('keeps an unfinished database to one side instead of deleting it', () => {
    mkdirSync(path.join(data, 'pg'), { recursive: true });
    writeFileSync(path.join(data, 'pg', 'half'), 'x');
    expect(run().status).toBe(0);
    expect(readFileSync(path.join(data, 'pg', 'marker'), 'utf8')).toBe('empty template');
    const kept = readdirSync(data).find((f) => f.startsWith('pg-unfinished-'));
    expect(kept && existsSync(path.join(data, kept, 'half'))).toBe(true);
  });

  it('refuses to start on the demo disk', () => {
    mkdirSync(data, { recursive: true });
    writeFileSync(path.join(data, '.demo-ready'), 'abc\n');
    const r = run();
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/DEMO/);
    expect(existsSync(path.join(data, 'pg'))).toBe(false);
  });
});
