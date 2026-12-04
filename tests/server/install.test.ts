import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { saveInstallDetails, getInstallPage, InstallError, NotFoundError, validatePhotos } from '@/server/install';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db);
});

const answers = { propertyType: 'house', bedrooms: 3, bathrooms: 1, boilerType: 'combi', boilerLocation: 'Kitchen cupboard', timescale: 'within_month' } as const;
const jpg = (name = 'a.jpg') => ({ name, type: 'image/jpeg', data: new Uint8Array([0xff, 0xd8, 0xff, 1, 2]) });

async function installEnquiry() {
  const [row] = await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', jobType: 'install', urgency: 2, phoneKind: 'mobile', customerPhone: '+447700900123', installToken: 'tok-install' }).returning());
  return row;
}
const reload = async (id: string) => (await withTenant(db, eng.id, (tx) => tx.select().from(enquiries)))[0];

describe('install details', () => {
  it('saves answers and photos against the enquiry', async () => {
    const e = await installEnquiry();
    await saveInstallDetails(db, p, 'tok-install', answers, [jpg(), jpg('b.jpg')]);
    const row = await reload(e.id);
    expect(row.installAnswers).toEqual(answers);
    expect(row.photoKeys).toHaveLength(2);
    expect(row.photoKeys[0]).toMatch(new RegExp(`^${eng.id}/${e.id}/[0-9a-f-]+\\.jpg$`));
    expect((await p.files.get(row.photoKeys[0]))?.contentType).toBe('image/jpeg');
  });

  it('the photo-link answers fill in the summary', async () => {
    const e = await installEnquiry();
    await saveInstallDetails(db, p, 'tok-install', answers, []);
    expect((await reload(e.id)).summary).toBe('New boiler quote: 3-bed house, 1 bathroom, combi now (kitchen cupboard), within a month');
  });

  it('caps photos at 6 in total', async () => {
    await installEnquiry();
    await saveInstallDetails(db, p, 'tok-install', answers, [jpg(), jpg(), jpg(), jpg(), jpg()]);
    await expect(saveInstallDetails(db, p, 'tok-install', answers, [jpg(), jpg()])).rejects.toThrow(/up to 6 photos/i);
  });

  it('rejects non-images and huge files', async () => {
    await installEnquiry();
    await expect(saveInstallDetails(db, p, 'tok-install', answers, [{ name: 'x.pdf', type: 'application/pdf', data: new Uint8Array([1]) }])).rejects.toBeInstanceOf(InstallError);
    await expect(saveInstallDetails(db, p, 'tok-install', answers, [{ name: 'big.jpg', type: 'image/jpeg', data: new Uint8Array(10 * 1024 * 1024 + 1) }])).rejects.toThrow(/10MB/);
  });

  it('rejects invalid answers', async () => {
    await installEnquiry();
    await expect(saveInstallDetails(db, p, 'tok-install', { ...answers, bedrooms: 0 }, [])).rejects.toBeInstanceOf(InstallError);
  });

  it('unknown token is not found', async () => {
    await expect(saveInstallDetails(db, p, 'nope', answers, [])).rejects.toBeInstanceOf(NotFoundError);
    expect(await getInstallPage(db, 'nope')).toBeNull();
  });

  it('page data shows the engineer and what was already sent', async () => {
    await installEnquiry();
    await saveInstallDetails(db, p, 'tok-install', answers, [jpg()]);
    const page = await getInstallPage(db, 'tok-install');
    expect(page).toMatchObject({ businessName: 'Gary Gas', photoCount: 1, answers });
  });
});

describe('photo types', () => {
  const ph = (type: string) => ({ name: 'x', type, data: new Uint8Array([1]) });
  it('takes real photo types and refuses SVG, which can carry a script', () => {
    expect(validatePhotos([ph('image/jpeg'), ph('image/heic')], 0)).toHaveLength(2);
    expect(() => validatePhotos([ph('image/svg+xml')], 0)).toThrow(InstallError);
  });
});
