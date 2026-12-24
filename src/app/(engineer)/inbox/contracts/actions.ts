'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { pounds, type ContractRates } from '@/domain/contract-pay';
import { ContractError, getContract, recordPayment, removePayment, saveContract } from '@/server/contracts';
import { hasRates } from '@/domain/tally';
import { priceFinished } from '@/server/tally';
import { requireEngineer } from '@/server/session';

const RATE_KEYS: (keyof ContractRates)[] = ['lgsr', 'service', 'repair', 'other', 'noAccess'];

/** CW: add or change a contract – name, CIS, rates per visit (typed in pounds). */
export async function saveContractAction(id: string | null, form: FormData) {
  const eng = await requireEngineer();
  const rates = {} as ContractRates;
  for (const k of RATE_KEYS) {
    const p = pounds(String(form.get(k) ?? ''));
    if (p === null) redirect(`${id ? `/inbox/contracts/${id}` : '/inbox/contracts'}?error=${encodeURIComponent('Type rates in pounds, like 24 or 61.50')}`);
    rates[k] = p;
  }
  let saved;
  try {
    const db = await getDb();
    const before = await getContract(db, eng, id);
    saved = await saveContract(db, eng, { id, name: String(form.get('name') ?? ''), cisRate: Number(form.get('cis')), rates, active: form.get('active') !== 'no' });
    if (before && !hasRates(before.rates)) await priceFinished(db, eng, saved);
  } catch (e) {
    if (!(e instanceof ContractError)) throw e;
    redirect(`${id ? `/inbox/contracts/${id}` : '/inbox/contracts'}?error=${encodeURIComponent(e.message)}`);
  }
  revalidatePath('/inbox/contracts');
  redirect(`/inbox/contracts/${saved.id}?saved=1`);
}

/** CW: money that arrived for a week's work. */
export async function recordPaymentAction(contractId: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  const c = await getContract(db, eng, contractId);
  if (!c) redirect('/inbox/contracts');
  const amount = pounds(String(form.get('amount') ?? ''));
  try {
    await recordPayment(db, eng, c, { weekStart: String(form.get('week') ?? ''), amount: amount ?? -1, receivedOn: String(form.get('received') ?? ''), note: String(form.get('note') ?? '') });
  } catch (e) {
    if (!(e instanceof ContractError)) throw e;
    redirect(`/inbox/contracts/${contractId}?error=${encodeURIComponent(e.message)}#pay`);
  }
  redirect(`/inbox/contracts/${contractId}?paid=1#weeks`);
}

export async function removePaymentAction(contractId: string, paymentId: string) {
  const eng = await requireEngineer();
  await removePayment(await getDb(), eng, paymentId);
  redirect(`/inbox/contracts/${contractId}#weeks`);
}
