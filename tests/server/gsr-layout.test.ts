import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { blankAppliance, type Appliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { startRecord, updateRecord } from '@/server/certificates';
import { startNotice, updateNotice } from '@/server/notices';
import { documentPdf, getDocument, getPublicDocument, sendDocument } from '@/server/documents';
import { setFeature } from '@/server/features';
import { readPdf } from '../lib/pdf-helpers';
import { insertEngineer } from '../helpers';

// R5: landlord and homeowner records print on the one-page landscape grid when gas certificates are on.
const clock = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
const done = (o: Partial<Appliance> = {}): Appliance => ({ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes', ...o });
const finished = async (kind?: 'homeowner' | 'service') => {
  const d = await startRecord(db, eng, { kind }, clock);
  await updateRecord(db, eng, d.id, (r) => {
    r.landlordName = 'Lena Landlord'; r.landlordAddress = '1 High St, SE12 0AA'; r.propertyAddress = '4 Elm Rd, SE12 9XX'; r.tenantName = 'Tom Tenant';
    r.appliances = [done(kind === 'service' ? { co: '8' } : {})];
    if (kind === 'service') r.service = { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' };
    r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no'; r.engineerSignature = [[[0.1, 0.2], [0.6, 0.5]]];
  }, { customerPhone: '+447700900321' });
  return d;
};
const pdfOf = async (id: string) => readPdf((await documentPdf(db, eng.id, (await getDocument(db, eng.id, id))!))!);

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { paperwork: true, certificates: true } } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
});

describe('gas safety record layout (flag: certificates)', () => {
  it('on: a landlord record is one landscape page in the grid layout, with the tenant', async () => {
    const r = await pdfOf((await finished()).id);
    expect(r.count).toBe(1);
    expect(r.pages[0].width).toBeCloseTo(841.89, 1);
    for (const s of ['Domestic Landlord Gas Safety Record', 'Details of site', 'Tom Tenant', 'Final check results', '07700 900321']) expect(r.text).toContain(s);
  });
  it('on: homeowner records use it too; boiler service records keep their usual layout', async () => {
    expect((await pdfOf((await finished('homeowner')).id)).text).toContain('Domestic Homeowner Gas Safety Record');
    const svc = await pdfOf((await finished('service')).id);
    expect(svc.pages[0].width).toBeCloseTo(595.28, 1);
    expect(svc.text).not.toContain('Final check results');
  });
  it('on: the private link sends the same grid layout', async () => {
    const d = await finished();
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(true);
    const pub = await getPublicDocument(db, (await getDocument(db, eng.id, d.id))!.shareToken!);
    expect((await readPdf(pub!.pdf)).text).toContain('Details of site');
  });
  it('on: prints the warning notice number against the unsafe appliance', async () => {
    const d = await finished();
    await updateRecord(db, eng, d.id, (r) => { r.appliances[0] = done({ safeToUse: 'no', defects: 'Flue spilling' }); });
    const n = await startNotice(db, eng, { recordId: d.id, applianceIndex: 0 }, clock);
    await updateNotice(db, eng, n.id, (x) => { x.classification = 'ID'; });
    const t = (await pdfOf(d.id)).text;
    expect(t).toContain(`Yes – ${n.number}`);
    expect(t).toContain('NO – UNSAFE');
  });
  it('off: exactly the old portrait layout', async () => {
    const d = await finished();
    await setFeature(db, eng.id, 'certificates', false);
    const r = await pdfOf(d.id);
    expect(r.pages[0].width).toBeCloseTo(595.28, 1);
    expect(r.text).toContain('Landlord gas safety record');
    expect(r.text).not.toContain('Details of site');
  });
});
