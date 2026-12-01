import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { addProperty, createCustomer, customerFromEnquiry, getCustomer, listCustomers, listProperties, CustomerError } from '@/server/customers';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer;
const make = (on: boolean) => insertEngineer(db, { settings: { features: { paperwork: on } } });
beforeEach(async () => { db = await createTestDb(); eng = await make(true); });

it('rides on the paperwork flag', () => { expect(FEATURES.paperwork).toMatchObject({ demo: true, live: false }); });

describe('customers and properties', () => {
  it('saves a customer with several properties', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900321', email: 'lena@example.com', billingAddress: '1 High St', billingPostcode: 'se12 8aa' });
    expect(c).toMatchObject({ name: 'Lena Landlord', phone: '+447700900321', billingPostcode: 'SE12 8AA' });
    await addProperty(db, eng, c.id, { address: '4 Elm Rd, Flat A', postcode: 'SE12 9XX', rented: true, tenantName: 'Tom Tenant', tenantPhone: '07700 900322' });
    await addProperty(db, eng, c.id, { address: '4 Elm Rd, Flat B', postcode: 'SE12 9XX' });
    const props = await listProperties(db, eng.id, c.id);
    expect(props).toHaveLength(2);
    expect(props.find((p) => p.address.endsWith('A'))).toMatchObject({ rented: true, tenantName: 'Tom Tenant', tenantPhone: '+447700900322' });
    expect(props.find((p) => p.address.endsWith('B'))).toMatchObject({ rented: false, tenantName: null });
  });
  it('needs a name, and an address for a property', async () => {
    await expect(createCustomer(db, eng, { name: '  ' })).rejects.toBeInstanceOf(CustomerError);
    const c = await createCustomer(db, eng, { name: 'A' });
    await expect(addProperty(db, eng, c.id, { address: '' })).rejects.toBeInstanceOf(CustomerError);
  });
  it('searches by name or postcode, ignoring case and spaces', async () => {
    const a = await createCustomer(db, eng, { name: 'Lena Landlord' });
    await addProperty(db, eng, a.id, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    await createCustomer(db, eng, { name: 'Bob Brown', billingPostcode: 'BR1 1AA' });
    expect((await listCustomers(db, eng.id, 'lena')).map((c) => c.name)).toEqual(['Lena Landlord']);
    expect((await listCustomers(db, eng.id, 'se129xx')).map((c) => c.name)).toEqual(['Lena Landlord']);
    expect((await listCustomers(db, eng.id, 'br1')).map((c) => c.name)).toEqual(['Bob Brown']);
    expect(await listCustomers(db, eng.id)).toHaveLength(2);
  });
  it('is off when the flag is off', async () => {
    const off = await make(false);
    await expect(createCustomer(db, off, { name: 'X' })).rejects.toBeInstanceOf(CustomerError);
  });
  it("one engineer can't see another's customers or properties", async () => {
    const other = await make(true);
    const c = await createCustomer(db, eng, { name: 'Lena Landlord' });
    await addProperty(db, eng, c.id, { address: '4 Elm Rd' });
    expect(await listCustomers(db, other.id)).toEqual([]);
    expect(await getCustomer(db, other.id, c.id)).toBeNull();
    expect(await listProperties(db, other.id, c.id)).toEqual([]);
    await expect(addProperty(db, other, c.id, { address: 'Sneaky' })).rejects.toBeInstanceOf(CustomerError);
  });
});

describe('from an enquiry', () => {
  const enq = async (e = eng, o: Partial<typeof enquiries.$inferInsert> = {}) => (await db.insert(enquiries).values({
    engineerId: e.id, source: 'missed_call', urgency: 1, phoneKind: 'mobile', installToken: Math.random().toString(36),
    customerName: 'Sam Example', customerPhone: '+447700900123', address: '9 Oak Lane', postcode: 'SE12 8BB', ...o,
  }).returning())[0];
  it('copies name, phone, address and postcode, with one property', async () => {
    const e = await enq();
    const c = await customerFromEnquiry(db, eng, e.id);
    expect(c).toMatchObject({ name: 'Sam Example', phone: '+447700900123', billingAddress: '9 Oak Lane', billingPostcode: 'SE12 8BB', enquiryId: e.id });
    expect(await listProperties(db, eng.id, c.id)).toMatchObject([{ address: '9 Oak Lane', postcode: 'SE12 8BB', rented: false }]);
  });
  it('does not make a second customer for the same enquiry', async () => {
    const e = await enq();
    const a = await customerFromEnquiry(db, eng, e.id);
    const b = await customerFromEnquiry(db, eng, e.id);
    expect(b.id).toBe(a.id);
    expect(await listCustomers(db, eng.id)).toHaveLength(1);
  });
  it('copes with a missing name and address', async () => {
    const e = await enq(eng, { customerName: null, address: null });
    const c = await customerFromEnquiry(db, eng, e.id);
    expect(c.name).toBe('+447700900123');
    expect(await listProperties(db, eng.id, c.id)).toHaveLength(1);
  });
  it("can't use another engineer's enquiry", async () => {
    const other = await make(true);
    const e = await enq(other);
    await expect(customerFromEnquiry(db, eng, e.id)).rejects.toBeInstanceOf(CustomerError);
  });
});
