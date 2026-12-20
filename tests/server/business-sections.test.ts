import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { DEFAULT_BUSINESS, demoBusinessDetails } from '@/domain/business';
import {
  businessChecklist, firstIncompleteBusinessHref, getBusinessDetails, getSavedBusiness, saveBusinessDetails, saveBusinessSection,
} from '@/server/business';
import { insertEngineer } from '../helpers';

// UX3: Business details as a short checklist – four sections, each saved on its own with the same rules as before.
let db: Db;
let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db); });

const yourBusiness = { tradingName: 'Gary Gas', companyName: '', companyNumber: '', addressLine1: '1 Demo Street', addressLine2: '', addressTown: 'London', addressPostcode: 'se12 0aa', phone: '020 7946 0000', email: '' };

describe('the checklist', () => {
  it('nothing saved: four rows, none ticked, and "fill in" goes to Your business', () => {
    const rows = businessChecklist(null);
    expect(rows.map((r) => r.title)).toEqual(['Your business', 'Gas Safe', 'Getting paid', 'Logo']);
    expect(rows.every((r) => !r.done)).toBe(true);
    expect(firstIncompleteBusinessHref(null)).toBe('/inbox/settings/business/your-business');
  });
  it('the demo details tick everything but the logo', () => {
    const rows = businessChecklist(demoBusinessDetails());
    expect(rows.map((r) => r.done)).toEqual([true, true, true, false]);
    expect(firstIncompleteBusinessHref(demoBusinessDetails())).toBe('/inbox/settings/business/logo');
  });
  it('Gas Safe missing: "fill in" goes straight to Gas Safe', () => {
    expect(firstIncompleteBusinessHref({ ...demoBusinessDetails(), gasSafeNumber: '' })).toBe('/inbox/settings/business/gas-safe');
  });
  it('bank details missing: Getting paid is not ticked', () => {
    expect(businessChecklist({ ...demoBusinessDetails(), sortCode: '' })[2].done).toBe(false);
  });
  it('all four done: "fill in" goes to the hub', () => {
    expect(firstIncompleteBusinessHref({ ...demoBusinessDetails(), logo: 'iVBORw0KGgo=' })).toBe('/inbox/settings/business');
  });
});

describe('saving one section', () => {
  it('saves only its own fields, keeping the others', async () => {
    await saveBusinessDetails(db, eng.id, demoBusinessDetails());
    const res = await saveBusinessSection(db, eng, 'gas-safe', { gasSafeNumber: '123456', engineerName: 'Gary G', licenceNumber: '', tradingName: 'Sneaky' });
    expect(res).toEqual({ ok: true });
    const d = await getBusinessDetails(db, eng.id);
    expect(d).toMatchObject({ gasSafeNumber: '123456', engineerName: 'Gary G', tradingName: 'Gary Gas', sortCode: '00-00-00' });
  });

  it('uses the same rules as before, per section', async () => {
    expect(await saveBusinessSection(db, eng, 'gas-safe', { gasSafeNumber: 'abc', engineerName: '' })).toEqual({ ok: false, errors: { gasSafeNumber: 'Gas Safe registration number is 5 to 8 digits', engineerName: 'Add your name' } });
    expect(await saveBusinessSection(db, eng, 'getting-paid', { sortCode: '12', accountNumber: '1', paymentTermsDays: '200' })).toEqual({ ok: false, errors: { sortCode: 'Sort code is six digits, like 00-00-00', accountNumber: 'Account number is eight digits', paymentTermsDays: 'Between 0 and 120 days' } });
    expect(await saveBusinessSection(db, eng, 'your-business', { ...yourBusiness, addressLine1: '', addressTown: '', addressPostcode: '', email: 'nope' })).toEqual({ ok: false, errors: { address: 'Add your business address', email: 'That email doesn’t look right' } });
    expect(await getSavedBusiness(db, eng.id)).toBeNull();
  });

  it('builds the printed address from the boxes', async () => {
    await saveBusinessSection(db, eng, 'your-business', yourBusiness);
    expect((await getSavedBusiness(db, eng.id))?.address).toBe('1 Demo Street, London, SE12 0AA');
  });

  it('a first save starts from what we know about the engineer, so one section can complete the record', async () => {
    // Live start: trading name, Gas Safe number, name and phone come from sign-up; the address is what's missing.
    await saveBusinessSection(db, eng, 'your-business', yourBusiness, { ...DEFAULT_BUSINESS, gasSafeNumber: '000000', engineerName: 'Gary' });
    const d = await getBusinessDetails(db, eng.id);
    expect(d).toMatchObject({ tradingName: 'Gary Gas', gasSafeNumber: '000000', engineerName: 'Gary', address: '1 Demo Street, London, SE12 0AA' });
  });

  it('a half-filled record is kept but does not count as business details yet (paperwork still asks for them)', async () => {
    await saveBusinessSection(db, eng, 'getting-paid', { bankName: 'Demo Bank', accountName: '', sortCode: '00-00-00', accountNumber: '00000000', paymentTermsDays: '30', vatRegistered: false, vatNumber: '', accountantEmail: '' }, DEFAULT_BUSINESS);
    expect(await getBusinessDetails(db, eng.id)).toBeNull();
    const saved = await getSavedBusiness(db, eng.id);
    expect(saved).toMatchObject({ sortCode: '00-00-00', paymentTermsDays: 30 });
    expect(businessChecklist(saved).map((r) => r.done)).toEqual([false, false, true, false]);
    expect(firstIncompleteBusinessHref(saved)).toBe('/inbox/settings/business/your-business');
  });

  it('logo: saves only the logo', async () => {
    await saveBusinessDetails(db, eng.id, demoBusinessDetails());
    expect(await saveBusinessSection(db, eng, 'logo', { logo: 'iVBORw0KGgo=' })).toEqual({ ok: true });
    expect(await getBusinessDetails(db, eng.id)).toMatchObject({ logo: 'iVBORw0KGgo=', tradingName: 'Gary Gas' });
  });
});
