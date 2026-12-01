'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { addProperty, createCustomer, customerFromEnquiry, CustomerError } from '@/server/customers';
import { requireEngineer } from '@/server/session';

const text = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string) : '');
const back = (path: string, error: string) => redirect(`${path}?error=${encodeURIComponent(error)}`);

export async function createCustomerAction(form: FormData) {
  const eng = await requireEngineer();
  let id: string;
  try {
    id = (await createCustomer(await getDb(), eng, {
      name: text(form, 'name'), phone: text(form, 'phone'), email: text(form, 'email'),
      billingAddress: text(form, 'billingAddress'), billingPostcode: text(form, 'billingPostcode'),
    })).id;
  } catch (e) {
    if (e instanceof CustomerError) return back('/inbox/customers/new', e.message);
    throw e;
  }
  redirect(`/inbox/customers/${id}`);
}

export async function addPropertyAction(customerId: string, form: FormData) {
  const eng = await requireEngineer();
  try {
    await addProperty(await getDb(), eng, customerId, {
      address: text(form, 'address'), postcode: text(form, 'postcode'), rented: form.get('rented') === 'yes',
      tenantName: text(form, 'tenantName'), tenantPhone: text(form, 'tenantPhone'),
    });
  } catch (e) {
    if (e instanceof CustomerError) return back(`/inbox/customers/${customerId}`, e.message);
    throw e;
  }
  revalidatePath(`/inbox/customers/${customerId}`);
  redirect(`/inbox/customers/${customerId}`);
}

export async function saveAsCustomerAction(enquiryId: string) {
  const eng = await requireEngineer();
  const c = await customerFromEnquiry(await getDb(), eng, enquiryId);
  redirect(`/inbox/customers/${c.id}`);
}
