'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { addressParts, isCustomerKind, type CustomerKind } from '@/domain/customer';
import { addProperty, createCustomer, CustomerError, updateCustomer, updateProperty, type NewCustomer, type NewProperty } from '@/server/customers';
import { requireEngineer } from '@/server/session';

const text = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string) : '');
const withError = (path: string, error: string) => redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(error)}`);
/** Where to go next when Gary started from "Who's it for?" on a record or an invoice. */
type Then = 'record' | 'invoice' | '';
const thenOf = (f: FormData): Then => { const t = text(f, 'then'); return t === 'record' || t === 'invoice' ? t : ''; };

function customerInput(form: FormData): NewCustomer {
  const kind: CustomerKind = isCustomerKind(text(form, 'kind')) ? (text(form, 'kind') as CustomerKind) : 'homeowner';
  const bill = addressParts(form, 'bill_');
  return {
    kind, firstName: text(form, 'firstName'), surname: text(form, 'surname'), companyName: text(form, 'companyName'), landlordName: text(form, 'landlordName'),
    phone: text(form, 'phone'), email: text(form, 'email'),
    billingAddress: bill.line1, billingLine2: bill.line2, billingTown: bill.town, billingPostcode: bill.postcode,
  };
}

function propertyInput(form: FormData): NewProperty {
  const p = addressParts(form, 'prop_');
  return {
    sameAsCustomer: form.get('same') === 'yes',
    address: p.line1, line2: p.line2, town: p.town, postcode: p.postcode,
    rented: form.get('rented') === 'yes', tenantName: text(form, 'tenantName'), tenantPhone: text(form, 'tenantPhone'),
  };
}

export async function createCustomerAction(form: FormData) {
  const eng = await requireEngineer();
  const then = thenOf(form);
  const enquiryId = text(form, 'enquiry') || null;
  const back = `/inbox/customers/new?${new URLSearchParams({ kind: text(form, 'kind'), ...(enquiryId ? { enquiry: enquiryId } : {}), ...(then ? { then } : {}) })}`;
  let id: string;
  try {
    id = (await createCustomer(await getDb(), eng, { ...customerInput(form), enquiryId }, { property: propertyInput(form) })).id;
  } catch (e) {
    if (e instanceof CustomerError) return withError(back, e.message);
    throw e;
  }
  revalidatePath('/inbox/customers');
  if (then === 'record') redirect(`/inbox/certificates/new?customer=${id}`);
  if (then === 'invoice') redirect(`/inbox/invoices/new?customer=${id}`);
  redirect(`/inbox/customers/${id}`);
}

export async function updateCustomerAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  try {
    await updateCustomer(await getDb(), eng, id, customerInput(form));
  } catch (e) {
    if (e instanceof CustomerError) return withError(`/inbox/customers/${id}/edit?kind=${encodeURIComponent(text(form, 'kind'))}`, e.message);
    throw e;
  }
  revalidatePath(`/inbox/customers/${id}`);
  redirect(`/inbox/customers/${id}`);
}

/** Add (propertyId null) or change a property. */
export async function savePropertyAction(customerId: string, propertyId: string | null, form: FormData) {
  const eng = await requireEngineer();
  const then = thenOf(form);
  const db = await getDb();
  let pid = propertyId;
  try {
    if (propertyId) await updateProperty(db, eng, customerId, propertyId, propertyInput(form));
    else pid = (await addProperty(db, eng, customerId, propertyInput(form))).id;
  } catch (e) {
    if (e instanceof CustomerError) return withError(`/inbox/customers/${customerId}/property/${propertyId ? `${propertyId}/edit` : 'new'}${then ? `?then=${then}` : ''}`, e.message);
    throw e;
  }
  revalidatePath(`/inbox/customers/${customerId}`);
  if (then === 'record') redirect(`/inbox/certificates/new?customer=${customerId}&property=${pid}`);
  redirect(`/inbox/customers/${customerId}`);
}
