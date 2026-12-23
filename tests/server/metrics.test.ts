import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { callLogs, enquiries, type Engineer } from '@/db/schema';
import { weeklyMetrics } from '@/server/metrics';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db); });
let n = 0;
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 2, h, m));
const add = (e: Partial<typeof enquiries.$inferInsert>) => { n++; return withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 5, phoneKind: 'mobile', installToken: `m${n}-${Math.random()}`, createdAt: at(9), ...e }).returning()).then((r) => r[0]); };

describe('pilot metrics', () => {
  it('counts sources, job types, calls, callbacks, wins and distance declines', async () => {
    const a = await add({ source: 'call', jobType: 'install', outcome: 'won', status: 'done', callbackAt: at(15, 10) }); // 370 min
    await add({ source: 'missed_call', jobType: 'no_heat', callbackAt: at(15, 30) }); // 390 min
    await add({ source: 'web_form', jobType: 'install', callbackAt: at(16, 0) }); // 420 min
    await add({ source: 'sms', status: 'declined', travelMinutes: 55 });
    await add({ source: 'sms', status: 'declined', travelMinutes: 10 });
    await add({ source: 'call', createdAt: new Date('2026-11-01T09:00:00Z') }); // outside range
    await withTenant(db, eng.id, (tx) => tx.insert(callLogs).values([
      { engineerId: eng.id, callSid: 'L1', kind: 'inbound', answeredLive: true, createdAt: at(16) },
      { engineerId: eng.id, callSid: 'L2', kind: 'inbound', enquiryId: a.id, createdAt: at(9) },
      { engineerId: eng.id, callSid: 'L3', kind: 'bridge', answeredLive: true, createdAt: at(15) },
    ]));
    const m = await weeklyMetrics(db, eng.id, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(m.bySource).toEqual({ call: 1, missed_call: 1, web_form: 1, sms: 2, manual: 0, whatsapp: 0 });
    expect(m.byJobType).toEqual({ install: 2, no_heat: 1, unknown: 2 });
    expect(m.callsLive).toBe(1);
    expect(m.callsCaptured).toBe(1);
    expect(m.medianMinutesToCallback).toBe(390);
    expect(m.won).toBe(1);
    expect(m.installs).toBe(2);
    expect(m.declinedOutsideArea).toBe(1);
  });

  it('median is null with no callbacks', async () => {
    const m = await weeklyMetrics(db, eng.id, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(m.medianMinutesToCallback).toBeNull();
    expect(m.bySource).toEqual({ call: 0, missed_call: 0, web_form: 0, sms: 0, manual: 0, whatsapp: 0 });
  });
});
