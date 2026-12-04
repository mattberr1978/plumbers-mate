import { describe, it, expect, beforeEach, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { addressParts } from '@/domain/customer';
import { FAKE_STREETS, fakeAddressFinder } from '@/providers/fake/addresses';
import type { AddressFinder } from '@/providers/types';
import { ADDRESS_CACHE_DAYS, DAILY_ADDRESS_LOOKUPS, findAddresses, wholePostcode } from '@/server/addresses';
import { createCustomer, listProperties, updateCustomer } from '@/server/customers';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer;
const make = (on: boolean) => insertEngineer(db, { settings: { features: { addressFinder: on, paperwork: true } } });
const spy = (): AddressFinder & { find: ReturnType<typeof vi.fn> } => {
  const real = fakeAddressFinder();
  return { find: vi.fn((pc: string) => real.find(pc)) };
};
beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE address_cache, address_lookups`);
  eng = await make(true);
});

it('is a new feature: on in the demo, off for real engineers', () => {
  expect(FEATURES.addressFinder).toMatchObject({ demo: true, live: false });
});

describe('the fake address finder (demo)', () => {
  it('finds a handful of houses on a made-up street for postcodes around Lee', async () => {
    const f = fakeAddressFinder();
    for (const [outcode, street] of Object.entries(FAKE_STREETS)) {
      const found = await f.find(`${outcode} 1AB`);
      expect(found.length).toBeGreaterThanOrEqual(5);
      for (const a of found) {
        expect(a.line1.endsWith(street)).toBe(true);
        expect(a).toMatchObject({ town: 'London', postcode: `${outcode} 1AB` });
      }
    }
    expect(Object.keys(FAKE_STREETS).sort()).toEqual(['SE12', 'SE13', 'SE3', 'SE6', 'SE9']);
  });
  it('only ever returns its own fictional streets, and nothing elsewhere', async () => {
    const f = fakeAddressFinder();
    const streets = Object.values(FAKE_STREETS);
    for (const pc of ['SE12 8AA', 'SE12 9XX', 'SE13 5XX', 'SE3 0AA', 'SE9 4QQ', 'SE6 2ZZ']) {
      for (const a of await f.find(pc)) expect(streets.some((s) => a.line1.endsWith(` ${s}`))).toBe(true);
    }
    expect(await f.find('SW1A 1AA')).toEqual([]);
    expect(await f.find('SE12')).toEqual([]);
    expect(await f.find('SE12 8AA')).toEqual(await f.find('se128aa'));
  });
});

describe('finding addresses', () => {
  it('tidies the postcode and returns the houses split into the four boxes', async () => {
    expect(wholePostcode(' se12  8aa ')).toBe('SE12 8AA');
    expect(wholePostcode('SE12')).toBeNull();
    const r = await findAddresses(db, eng, 'se128aa', { finder: spy() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.postcode).toBe('SE12 8AA');
    expect(r.addresses[0]).toEqual({ line1: expect.stringMatching(/^\d+ Radiator Row$/), line2: '', town: 'London', postcode: 'SE12 8AA' });
  });
  it('asks for the whole postcode', async () => {
    const f = spy();
    expect(await findAddresses(db, eng, 'SE12', { finder: f })).toEqual({ ok: false, error: expect.stringMatching(/whole postcode/) });
    expect(f.find).not.toHaveBeenCalled();
  });
  it('does nothing when the flag is off', async () => {
    const off = await make(false);
    const f = spy();
    const r = await findAddresses(db, off, 'SE12 8AA', { finder: f });
    expect(r.ok).toBe(false);
    expect(f.find).not.toHaveBeenCalled();
  });
  it('uses the cache for 30 days without calling the provider again', async () => {
    const f = spy();
    const now = new Date('2026-12-03T10:00:00Z');
    await findAddresses(db, eng, 'SE12 8AA', { finder: f, now });
    const again = await findAddresses(db, eng, 'SE12 8AA', { finder: f, now: new Date(now.getTime() + (ADDRESS_CACHE_DAYS - 1) * 864e5) });
    expect(again.ok && again.addresses.length).toBeGreaterThan(0);
    // Another engineer looking up the same postcode gets it from the cache too – it's public address data.
    await findAddresses(db, await make(true), 'se12 8aa', { finder: f, now });
    expect(f.find).toHaveBeenCalledTimes(1);
    await findAddresses(db, eng, 'SE12 8AA', { finder: f, now: new Date(now.getTime() + (ADDRESS_CACHE_DAYS + 1) * 864e5) });
    expect(f.find).toHaveBeenCalledTimes(2);
  });
  it('stops at the daily limit (cache hits don’t count), and starts again the next day', async () => {
    expect(DAILY_ADDRESS_LOOKUPS).toBe(200);
    const f = spy();
    const now = new Date('2026-12-03T10:00:00Z');
    expect((await findAddresses(db, eng, 'SE12 8AA', { finder: f, now, limit: 2 })).ok).toBe(true);
    expect((await findAddresses(db, eng, 'SE12 8AA', { finder: f, now, limit: 2 })).ok).toBe(true);
    expect((await findAddresses(db, eng, 'SE12 8AB', { finder: f, now, limit: 2 })).ok).toBe(true);
    const over = await findAddresses(db, eng, 'SE12 8AD', { finder: f, now, limit: 2 });
    expect(over).toEqual({ ok: false, error: expect.stringMatching(/type this one in yourself/) });
    expect(f.find).toHaveBeenCalledTimes(2);
    // Another engineer has their own count.
    expect((await findAddresses(db, await make(true), 'SE12 8AD', { finder: f, now, limit: 2 })).ok).toBe(true);
    expect((await findAddresses(db, eng, 'SE12 8AE', { finder: f, now: new Date('2026-12-04T09:00:00Z'), limit: 2 })).ok).toBe(true);
  });
  it('lets Gary type it himself when the provider fails or finds nothing', async () => {
    const broken: AddressFinder = { find: async () => { throw new Error('down'); } };
    expect(await findAddresses(db, eng, 'SE12 8AA', { finder: broken })).toEqual({ ok: false, error: expect.stringMatching(/type the address in yourself/) });
    expect(await findAddresses(db, eng, 'SW1A 1AA', { finder: fakeAddressFinder() })).toEqual({ ok: true, postcode: 'SW1A 1AA', addresses: [] });
  });
});

describe('picked addresses fill the boxes, and "same address" is a real copy', () => {
  it('a picked address reads back as the four boxes', async () => {
    const r = await findAddresses(db, eng, 'SE13 5XX', { finder: fakeAddressFinder() });
    if (!r.ok) throw new Error(r.error);
    const picked = r.addresses[0];
    const form = new FormData();
    for (const [k, v] of Object.entries(picked)) form.set(`bill_${k}`, v);
    expect(addressParts(form, 'bill_')).toEqual(picked);
  });
  it('a homeowner’s property copies their address, and later changes to the customer don’t follow', async () => {
    const r = await findAddresses(db, eng, 'SE12 9XX', { finder: fakeAddressFinder() });
    if (!r.ok) throw new Error(r.error);
    const a = r.addresses[1];
    const c = await createCustomer(db, eng, { kind: 'homeowner', firstName: 'Hana', surname: 'Home', billingAddress: a.line1, billingTown: a.town, billingPostcode: a.postcode }, { property: { sameAsCustomer: true, address: '' } });
    await updateCustomer(db, eng, c.id, { kind: 'homeowner', firstName: 'Hana', surname: 'Home', billingAddress: '1 Somewhere Else', billingPostcode: 'SE3 0AA' });
    const [p] = await listProperties(db, eng.id, c.id);
    expect(p).toMatchObject({ address: a.line1, town: 'London', postcode: 'SE12 9XX' });
  });
});

it('manual entry works with no address provider at all', async () => {
  const form = new FormData();
  form.set('prop_line1', '7 Made Up Street'); form.set('prop_postcode', 'SE12 0ZZ');
  expect(addressParts(form, 'prop_')).toEqual({ line1: '7 Made Up Street', line2: '', town: '', postcode: 'SE12 0ZZ' });
});
