import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, messages, type Engineer, type Enquiry } from '@/db/schema';
import { extractPostcode, isFullPostcode } from '@/domain/postcode';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { FLAGS, type Flag, type Reading } from '@/providers/types';
import { bigJobLabel } from '@/domain/bigjob';
import { installSummary, type InstallAnswersLike } from '@/domain/install-summary';
import { isFeatureOn } from './features';
import { enrichEnquiry, getEnquiry, inboxLink, sendEngineerSms } from './enquiries';

/**
 * Run the reader over an enquiry's text and store what it finds – for the engineer only.
 * Name, address and postcode are only filled in when missing; summary, boiler and flags follow the latest text.
 * Boiler-quote answers (web form or photo link) feed the summary too, so a form with no message still gets one.
 */
export async function applyReading(db: Db, p: Providers, eng: Engineer, enquiryId: string, clock: Clock): Promise<Enquiry> {
  const e = await getEnquiry(db, eng.id, enquiryId);
  const answers = (e?.installAnswers ?? null) as InstallAnswersLike | null;
  if (!e || (!e.transcript?.trim() && !answers)) return e!;
  const said = e.transcript?.trim() ?? '';
  const r: Reading = said
    ? await p.reader.read(said, { engineerFirstName: eng.branding.ownerFirstName })
    : { customerName: null, address: null, postcode: null, summary: null, boilerMake: null, flags: [] };
  // Phone option 3 is "new boiler or anything else": treat it as a boiler quote when they say so.
  const wantsBoiler = e.jobType === 'other' && !!said && /\b(new|replace(?:ment)?|install(?:ation)?|quote)\b[\w\s]{0,20}\b(boiler|combi)\b|\b(boiler|combi)\b[\w\s]{0,15}\b(replace(?:ment)?|quote|install(?:ation)?)\b/i.test(said);
  // Big jobs are only noticed while the feature is on, so with it off nothing changes.
  const bigJobsOn = isFeatureOn(eng, 'bigJobAlert');
  // Filling in the boiler-quote form is itself a big job.
  const allFlags: Flag[] = answers ? [...r.flags, 'big_job'] : r.flags;
  const readFlags = bigJobsOn ? allFlags : allFlags.filter((f) => f !== 'big_job');
  const needsPostcode = !e.postcode || !isFullPostcode(e.postcode);
  // Only a valid full postcode is trusted, so the customer is still asked when it's partial or garbled.
  const pc = r.postcode ? extractPostcode(r.postcode) : null;
  const newPostcode = needsPostcode && pc && isFullPostcode(pc) ? pc : null;
  await withTenant(db, eng.id, (tx) =>
    tx
      .update(enquiries)
      .set({
        customerName: e.customerName ?? r.customerName,
        address: e.address ?? r.address,
        summary: answers ? installSummary(r.summary ?? (said ? e.summary : null), answers) : r.summary ?? e.summary,
        boilerMake: r.boilerMake ?? e.boilerMake,
        flags: FLAGS.filter((f) => e.flags.includes(f) || readFlags.includes(f)),
        ...(newPostcode ? { postcode: newPostcode } : {}),
        ...(wantsBoiler ? { jobType: 'install' as const, urgency: 2 } : {}),
      })
      .where(eq(enquiries.id, e.id)),
  );
  const updated = newPostcode ? await enrichEnquiry(db, p, eng, e.id) : (await getEnquiry(db, eng.id, e.id))!;

  if (updated.flags.includes('gas_smell')) {
    const sent = await withTenant(db, eng.id, (tx) =>
      tx.select({ id: messages.id }).from(messages).where(and(eq(messages.enquiryId, e.id), eq(messages.kind, 'gas_alert'))),
    );
    if (!sent.length) {
      const who = updated.customerName || updated.customerPhone || 'withheld number';
      const where = updated.outcode || 'postcode ?';
      await sendEngineerSms(db, p, eng, 'gas_alert', `GAS SMELL mentioned by ${who}, ${where}. Check they've rung 0800 111 999. ${inboxLink(e.id)}`, e.id);
    }
  }
  if (bigJobsOn && eng.settings.bigJobAlert !== false && updated.flags.includes('big_job')) {
    const sent = await withTenant(db, eng.id, (tx) =>
      tx.select({ id: messages.id }).from(messages).where(and(eq(messages.enquiryId, e.id), eq(messages.kind, 'big_job_alert'))),
    );
    if (!sent.length) {
      const where = updated.outcode ? [updated.outcode, updated.areaName].filter(Boolean).join(' ') : 'postcode ?';
      await sendEngineerSms(db, p, eng, 'big_job_alert', `BIG JOB: ${said ? bigJobLabel(said) : 'new boiler quote'}, ${where}. ${inboxLink(e.id)}`, e.id);
    }
  }
  void clock;
  return (await getEnquiry(db, eng.id, e.id))!;
}
