import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { demoLogin, isDemo, callHref } from '@/server/demo';
import { verifySessionToken } from '@/server/auth';
import { insertEngineer } from '../helpers';

let db: Db;
const saved = process.env.PROVIDERS;
beforeEach(async () => { db = await createTestDb(); });
afterEach(() => { process.env.PROVIDERS = saved; });

describe('demo mode shortcuts', () => {
  it('logs straight into an engineer inbox without a code in demo mode', async () => {
    const eng = await insertEngineer(db);
    const token = await demoLogin(db, eng.id);
    expect(await verifySessionToken(token!)).toBe(eng.id);
  });

  it('refuses the shortcut outside demo mode', async () => {
    const eng = await insertEngineer(db);
    process.env.PROVIDERS = 'twilio';
    expect(isDemo()).toBe(false);
    expect(await demoLogin(db, eng.id)).toBeNull();
  });

  it('unknown engineers get nothing', async () => {
    expect(await demoLogin(db, '00000000-0000-0000-0000-000000000000')).toBeNull();
  });

  it('website call buttons go to the simulator in demo mode and dial for real otherwise', async () => {
    const eng = await insertEngineer(db, { slug: 'gary-gas', businessNumber: '+447700900100' });
    expect(callHref(eng)).toBe('/admin/sim?engineer=gary-gas');
    process.env.PROVIDERS = 'twilio';
    expect(callHref(eng)).toBe('tel:+447700900100');
  });
});
