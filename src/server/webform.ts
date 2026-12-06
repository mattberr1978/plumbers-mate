import { and, eq, gte, count } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { normalisePhone, storedPhone } from '@/domain/phone';
import { extractPostcode } from '@/domain/postcode';
import { HEARD_ABOUT_VALUES, type HeardAbout } from '@/domain/heard-about';
import { isFeatureOn } from './features';
import { JOB_TYPES, type JobType } from '@/domain/types';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry } from './enquiries';
import { applyReading } from './reading';
import { InstallAnswersSchema, InstallError, storePhotos, validatePhotos, type Photo } from './install';

export interface WebEnquiryInput {
  name: string;
  phone: string;
  postcode: string;
  jobType: JobType | string;
  message?: string;
  install?: unknown;
  photos?: Photo[];
  heardAbout?: string;
  website?: string; // honeypot
}

export type WebEnquiryResult = { ok: true } | { ok: false; errors: Record<string, string> };

const Base = z.object({
  name: z.string().trim().min(1, 'Please tell us your name').max(80),
  phone: z.string().refine((v) => !!normalisePhone(v), 'Please enter a UK phone number'),
  postcode: z.string().refine((v) => !!extractPostcode(v), 'Please enter your postcode'),
  jobType: z.enum(JOB_TYPES, { message: 'Please choose what you need' }),
  message: z.string().trim().max(2000).optional(),
});

/** Spam caps: at most this many website enquiries per engineer per hour, and per phone number per day. */
export const WEB_FORM_MAX_PER_HOUR = 20;
export const WEB_FORM_MAX_PER_PHONE_PER_DAY = 3;

async function overWebFormCap(db: Db, eng: Engineer, rawPhone: string, now: Date): Promise<boolean> {
  const phone = storedPhone(rawPhone);
  return withTenant(db, eng.id, async (tx) => {
    const web = eq(enquiries.source, 'web_form');
    const [{ n: hour }] = await tx.select({ n: count() }).from(enquiries).where(and(web, gte(enquiries.createdAt, new Date(now.getTime() - 3_600_000))));
    if (hour >= WEB_FORM_MAX_PER_HOUR) return true;
    if (!phone) return false;
    const [{ n: day }] = await tx.select({ n: count() }).from(enquiries).where(and(web, eq(enquiries.customerPhone, phone), gte(enquiries.createdAt, new Date(now.getTime() - 86_400_000))));
    return day >= WEB_FORM_MAX_PER_PHONE_PER_DAY;
  });
}

export async function submitWebEnquiry(db: Db, p: Providers, eng: Engineer, input: WebEnquiryInput, clock: Clock): Promise<WebEnquiryResult> {
  if (input.website && input.website.trim()) return { ok: true };

  const errors: Record<string, string> = {};
  const base = Base.safeParse(input);
  if (!base.success) for (const issue of base.error.issues) errors[String(issue.path[0])] ??= issue.message;

  let install: z.infer<typeof InstallAnswersSchema> | null = null;
  let photos: Photo[] = [];
  if (input.jobType === 'install') {
    const parsed = InstallAnswersSchema.safeParse(input.install ?? {});
    if (!parsed.success) errors.install = 'Please fill in the boiler details';
    else install = parsed.data;
    try {
      photos = validatePhotos(input.photos ?? [], 0);
    } catch (e) {
      if (e instanceof InstallError) errors.photos = e.message;
      else throw e;
    }
  }
  // boilerPhotos: no-heat and service enquiries can send the labelled photos too (no boiler questions).
  let extraPhotos: Photo[] = [];
  if (!install && isFeatureOn(eng, 'boilerPhotos') && (input.jobType === 'no_heat' || input.jobType === 'service_cert')) {
    try {
      extraPhotos = validatePhotos(input.photos ?? [], 0);
    } catch (e) {
      if (e instanceof InstallError) errors.photos = e.message;
      else throw e;
    }
  }
  if (Object.keys(errors).length || !base.success) return { ok: false, errors };

  const data = base.data;
  if (await overWebFormCap(db, eng, data.phone, clock.now())) {
    console.warn(`Website form cap reached for engineer ${eng.id}: enquiry ignored`);
    return { ok: true };
  }
  const heardAbout = isFeatureOn(eng, 'heardAbout') ? (HEARD_ABOUT_VALUES as string[]).find((v) => v === input.heardAbout) as HeardAbout | undefined : undefined;
  const { enquiry } = await createOrAttachEnquiry(
    db,
    eng,
    { source: 'web_form', rawPhone: data.phone, customerName: data.name, jobType: data.jobType, text: data.message, postcode: extractPostcode(data.postcode) ?? undefined },
    clock,
  );
  if (heardAbout) {
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ heardAbout }).where(eq(enquiries.id, enquiry.id)));
  }
  if (install) {
    const keys = await storePhotos(db, p, enquiry, photos);
    await withTenant(db, eng.id, (tx) =>
      tx.update(enquiries).set({ installAnswers: install, photoKeys: [...enquiry.photoKeys, ...keys] }).where(eq(enquiries.id, enquiry.id)),
    );
  }
  if (extraPhotos.length) {
    const keys = await storePhotos(db, p, enquiry, extraPhotos);
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ photoKeys: [...enquiry.photoKeys, ...keys] }).where(eq(enquiries.id, enquiry.id)));
  }
  await enrichEnquiry(db, p, eng, enquiry.id);
  await acknowledge(db, p, eng, await applyReading(db, p, eng, enquiry.id, clock), clock);
  return { ok: true };
}
