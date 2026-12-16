'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { CertificateError, startRecord } from '@/server/certificates';
import { getVisit } from '@/server/visits';
import { requireEngineer } from '@/server/session';

/** N4: start this year's record for the visit – same customer, property and boiler as last year. */
export async function startVisitRecordAction(bookingId: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  const v = await getVisit(db, eng, bookingId);
  if (!v) redirect('/inbox/jobs');
  const boiler = v.content?.appliances?.[0];
  let id: string;
  try {
    id = (await startRecord(db, eng, {
      customerId: v.customerId ?? undefined, propertyId: v.propertyId ?? undefined,
      kind: v.record.type === 'service_record' ? 'service' : (v.content?.kind ?? 'landlord'),
      appliance: boiler ? { make: boiler.make, model: boiler.model, defects: '', remedial: '' } : undefined,
    }, systemClock)).id;
  } catch (e) {
    if (e instanceof CertificateError) redirect(`/inbox/visit/${bookingId}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/inbox/certificates/${id}`);
}
