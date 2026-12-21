import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { FEATURES } from '@/domain/features';
import { addProperty, billingAddress, createCustomer, customerForEnquiry, enquiryPrefill, getCustomer, getProperty, listCustomers, listProperties, pickList, propertyAddress, recentCustomerIds, searchCustomers, updateCustomer, updateProperty, CustomerError } from '@/server/customers';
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
  describe('searchCustomers (find a customer fast)', () => {
    const names = async (q: string) => (await searchCustomers(db, eng.id, q)).map((c) => c.name);
    beforeEach(async () => {
      const a = await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900123', email: 'lena@example.test', billingAddress: '9 High St', billingTown: 'Lee', billingPostcode: 'SE12 8AA' });
      await addProperty(db, eng, a.id, { address: '4 Elm Road', town: 'Blackheath', postcode: 'SE3 9XX', tenantName: 'Tom Tenant', tenantPhone: '07700 900555' });
      await createCustomer(db, eng, { name: 'Bob Brown', phone: '+447700900777', billingPostcode: 'BR1 1AA' });
    });
    it.each([['lena'], ['LANDLORD'], ['elm road'], ['high st'], ['blackheath'], ['lee'], ['tom tenant'], ['lena@example']])('finds by %s', async (q) => {
      expect(await names(q)).toEqual(['Lena Landlord']);
    });
    it('finds by phone in any format', async () => {
      for (const q of ['07700 900123', '+447700900123', '447700 900123', '900123', '07700900123', '0044 7700 900123']) expect(await names(q)).toEqual(['Lena Landlord']);
      expect(await names('07700 900777')).toEqual(['Bob Brown']);
      expect(await names('900555')).toEqual(['Lena Landlord']);
    });
    it('finds by postcode with or without the space, in any case', async () => {
      for (const q of ['SE12 8AA', 'se128aa', 'se12']) expect(await names(q)).toEqual(['Lena Landlord']);
      for (const q of ['SE3 9XX', 'se39xx']) expect(await names(q)).toEqual(['Lena Landlord']);
      expect(await names('br11aa')).toEqual(['Bob Brown']);
    });
    it('needs every word to match', async () => {
      expect(await names('lena elm')).toEqual(['Lena Landlord']);
      expect(await names('lena brown')).toEqual([]);
    });
    it('shows the 10 most recent under 3 characters', async () => {
      for (let i = 0; i < 12; i++) await createCustomer(db, eng, { name: `Extra ${i}` });
      expect(await names('')).toHaveLength(10);
      expect(await names('le')).toHaveLength(10);
      expect((await names('')).includes('Extra 11')).toBe(true);
    });
    it('says nothing for no match', async () => { expect(await names('xyzzy')).toEqual([]); });
  });
  it('is off when the flag is off', async () => {
    const off = await make(false);
    await expect(createCustomer(db, off, { name: 'X' })).rejects.toBeInstanceOf(CustomerError);
    const c = await createCustomer(db, eng, { name: 'Sam Example' });
    await expect(updateCustomer(db, off, c.id, { firstName: 'Y' })).rejects.toBeInstanceOf(CustomerError);
    await expect(updateProperty(db, off, c.id, c.id, { address: 'Y' })).rejects.toBeInstanceOf(CustomerError);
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

describe('who they are, names and addresses in boxes (C8)', () => {
  it('keeps first name and surname apart, and shows them together', async () => {
    const c = await createCustomer(db, eng, { kind: 'landlord', firstName: 'Lena', surname: 'Landlord', billingAddress: '1 High St', billingLine2: 'Flat 2', billingTown: 'London', billingPostcode: 'se12 8aa' });
    expect(c).toMatchObject({ kind: 'landlord', name: 'Lena Landlord', firstName: 'Lena', surname: 'Landlord', billingAddress: '1 High St', billingLine2: 'Flat 2', billingTown: 'London', billingPostcode: 'SE12 8AA' });
    expect(billingAddress(c)).toBe('1 High St, Flat 2, London, SE12 8AA');
  });
  it('a surname is optional; a first name is not', async () => {
    expect((await createCustomer(db, eng, { kind: 'homeowner', firstName: 'Sam', surname: '' })).name).toBe('Sam');
    await expect(createCustomer(db, eng, { kind: 'homeowner', firstName: ' ', surname: 'Smith' })).rejects.toThrow('first name');
  });
  it('agents and contractors go by company name; an agent can name the landlord', async () => {
    const a = await createCustomer(db, eng, { kind: 'agent', companyName: 'Demo Lettings', landlordName: 'Lena Landlord', firstName: '' });
    expect(a).toMatchObject({ kind: 'agent', name: 'Demo Lettings', landlordName: 'Lena Landlord' });
    await expect(createCustomer(db, eng, { kind: 'contractor', companyName: '', firstName: '' })).rejects.toThrow('company name');
    const h = await createCustomer(db, eng, { kind: 'homeowner', firstName: 'Sam', companyName: 'Ignored', landlordName: 'Ignored' });
    expect(h).toMatchObject({ companyName: null, landlordName: null });
  });
  it('a homeowner’s property is “same as their address” – a real copy of the boxes', async () => {
    const c = await createCustomer(db, eng, { kind: 'homeowner', firstName: 'Hana', billingAddress: '2 Oak Road', billingTown: 'London', billingPostcode: 'SE12 9YY' }, { property: { address: '', sameAsCustomer: true } });
    const [p] = await listProperties(db, eng.id, c.id);
    expect(p).toMatchObject({ address: '2 Oak Road', line2: null, town: 'London', postcode: 'SE12 9YY', rented: false });
    await updateCustomer(db, eng, c.id, { kind: 'homeowner', firstName: 'Hana', billingAddress: '9 New Street' });
    expect((await listProperties(db, eng.id, c.id))[0].address).toBe('2 Oak Road');
  });
  it('same-as is skipped when there is no address yet, and refused when adding a property later', async () => {
    const c = await createCustomer(db, eng, { kind: 'homeowner', firstName: 'Hana' }, { property: { address: '', sameAsCustomer: true } });
    expect(await listProperties(db, eng.id, c.id)).toEqual([]);
    await expect(addProperty(db, eng, c.id, { address: '', sameAsCustomer: true })).rejects.toBeInstanceOf(CustomerError);
  });
  it('saves a landlord and their first property in the same step', async () => {
    const c = await createCustomer(db, eng, { kind: 'landlord', firstName: 'Lena' }, { property: { address: '4 Elm Rd', line2: 'Flat A', postcode: 'SE12 9XX', rented: true, tenantName: 'Tom Tenant', tenantPhone: '07700 900322' } });
    const [p] = await listProperties(db, eng.id, c.id);
    expect(propertyAddress(p)).toBe('4 Elm Rd, Flat A, SE12 9XX');
    expect(p).toMatchObject({ rented: true, tenantName: 'Tom Tenant', tenantPhone: '+447700900322' });
    const none = await createCustomer(db, eng, { kind: 'landlord', firstName: 'Lou' }, { property: { address: '' } });
    expect(await listProperties(db, eng.id, none.id)).toEqual([]);
    await expect(createCustomer(db, eng, { kind: 'landlord', firstName: 'Lou' }, { property: { address: '', postcode: 'SE12 9XX' } })).rejects.toBeInstanceOf(CustomerError);
  });
  it('edits a customer and a property', async () => {
    const c = await createCustomer(db, eng, { name: 'Sam Example' });
    const p = await addProperty(db, eng, c.id, { address: '4 Elm Rd' });
    const c2 = await updateCustomer(db, eng, c.id, { kind: 'homeowner', firstName: 'Sam', surname: 'Sample', phone: '07700 900111' });
    expect(c2).toMatchObject({ name: 'Sam Sample', phone: '+447700900111' });
    await updateProperty(db, eng, c.id, p.id, { address: '5 Elm Rd', town: 'London', rented: true, tenantName: 'Tia' });
    expect(await getProperty(db, eng.id, c.id, p.id)).toMatchObject({ address: '5 Elm Rd', town: 'London', rented: true, tenantName: 'Tia' });
    await expect(updateCustomer(db, eng, c.id, { kind: 'homeowner', firstName: '' })).rejects.toBeInstanceOf(CustomerError);
  });
  it("can't edit another engineer's customer or property", async () => {
    const other = await make(true);
    const c = await createCustomer(db, eng, { name: 'Sam Example' });
    const p = await addProperty(db, eng, c.id, { address: '4 Elm Rd' });
    await expect(updateCustomer(db, other, c.id, { firstName: 'Hacked' })).rejects.toBeInstanceOf(CustomerError);
    await expect(updateProperty(db, other, c.id, p.id, { address: 'Hacked' })).rejects.toBeInstanceOf(CustomerError);
    expect((await getCustomer(db, eng.id, c.id))!.name).toBe('Sam Example');
  });
  it('“Who’s it for?” lists customers with their properties', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord' });
    await addProperty(db, eng, c.id, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    await createCustomer(db, eng, { name: 'Bob Brown' });
    const all = await pickList(db, eng.id);
    expect(all.map((x) => [x.customer.name, x.properties.length])).toEqual([['Bob Brown', 0], ['Lena Landlord', 1]]);
    expect((await pickList(db, eng.id, 'se12 9xx')).map((x) => x.customer.name)).toEqual(['Lena Landlord']);
  });
});

describe('from an enquiry', () => {
  const enq = async (e = eng, o: Partial<typeof enquiries.$inferInsert> = {}) => (await db.insert(enquiries).values({
    engineerId: e.id, source: 'missed_call', urgency: 1, phoneKind: 'mobile', installToken: Math.random().toString(36),
    customerName: 'Sam Example', customerPhone: '+447700900123', address: '9 Oak Lane', postcode: 'SE12 8BB', areaName: 'Lee', ...o,
  }).returning())[0];
  it('fills in the Add customer form – name split, phone, street, town and postcode – without saving anything', async () => {
    const e = await enq();
    expect(await enquiryPrefill(db, eng.id, e.id)).toEqual({ enquiryId: e.id, firstName: 'Sam', surname: 'Example', phone: '07700 900123', line1: '9 Oak Lane', town: 'Lee', postcode: 'SE12 8BB' });
    expect(await listCustomers(db, eng.id)).toEqual([]);
  });
  it('copes with a missing name and address', async () => {
    const e = await enq(eng, { customerName: null, address: null, areaName: null });
    expect(await enquiryPrefill(db, eng.id, e.id)).toMatchObject({ firstName: '', surname: '', line1: '', town: '', postcode: 'SE12 8BB' });
  });
  it('remembers which enquiry a customer came from', async () => {
    const e = await enq();
    expect(await customerForEnquiry(db, eng.id, e.id)).toBeNull();
    const c = await createCustomer(db, eng, { name: 'Sam Example', enquiryId: e.id });
    expect((await customerForEnquiry(db, eng.id, e.id))?.id).toBe(c.id);
  });
  it("can't use another engineer's enquiry", async () => {
    const other = await make(true);
    const e = await enq(other);
    expect(await enquiryPrefill(db, eng.id, e.id)).toBeNull();
  });
});

describe('recentCustomerIds', () => {
  it('puts the most recently used first and stops at the limit', async () => {
    const a = await createCustomer(db, eng, { name: 'Ann' });
    const b = await createCustomer(db, eng, { name: 'Bea' });
    const c = await createCustomer(db, eng, { name: 'Cal' });
    expect(await recentCustomerIds(db, eng.id, 2)).toEqual([c.id, b.id]);
    expect(await recentCustomerIds(db, eng.id)).toEqual([c.id, b.id, a.id]);
  });
});
