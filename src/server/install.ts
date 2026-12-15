import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, type Enquiry } from '@/db/schema';
import type { Providers } from '@/providers';
import { findEngineerById } from './enquiries';
import { isFeatureOn } from './features';
import { applyReading } from './reading';
import { systemClock } from '@/domain/time';
import type { PhotoKind } from '@/domain/boiler-photos';

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const InstallAnswersSchema = z.object({
  propertyType: z.enum(['house', 'flat', 'bungalow', 'other']),
  bedrooms: z.coerce.number().int().min(1).max(10),
  bathrooms: z.coerce.number().int().min(1).max(6),
  boilerType: z.enum(['combi', 'system', 'regular', 'not_sure']),
  boilerLocation: z.string().trim().max(100),
  timescale: z.enum(['asap', 'within_month', '1_3_months', 'just_looking']),
});
export type InstallAnswers = z.infer<typeof InstallAnswersSchema>;

export interface Photo { name: string; type: string; data: Uint8Array; /** Which of the three boiler photos this is (only when the boilerPhotos feature asked for it). */ kind?: PhotoKind }

export class InstallError extends Error {}
export class NotFoundError extends Error {}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' };

/** Photo types we accept, and their file endings (RD route day photos use the same rules). */
export const PHOTO_EXT = EXT;

/** Token lookup deliberately bypasses RLS: the unguessable install token is the customer's credential. */
async function byToken(db: Db, token: string): Promise<Enquiry | null> {
  if (!token || token.length < 6) return null;
  const [row] = await db.select().from(enquiries).where(eq(enquiries.installToken, token));
  return row ?? null;
}

export function validatePhotos(photos: Photo[], existing: number) {
  const real = photos.filter((ph) => ph.data.byteLength > 0);
  if (existing + real.length > MAX_PHOTOS) throw new InstallError(`You can send up to 6 photos in total (${existing} already sent).`);
  for (const ph of real) {
    // Only real photo types: an SVG "image" can carry a script.
    if (!EXT[ph.type]) throw new InstallError(`“${ph.name}” isn't a photo.`);
    if (ph.data.byteLength > MAX_PHOTO_BYTES) throw new InstallError(`“${ph.name}” is over 10MB.`);
  }
  return real;
}

export async function storePhotos(db: Db, p: Providers, enquiry: Enquiry, photos: Photo[]): Promise<string[]> {
  const keys: string[] = [];
  for (const ph of photos) {
    const key = `${enquiry.engineerId}/${enquiry.id}/${ph.kind ? `${ph.kind}-` : ''}${crypto.randomUUID()}.${EXT[ph.type] ?? 'img'}`;
    await p.files.put(key, ph.data, ph.type);
    keys.push(key);
  }
  return keys;
}

export async function saveInstallDetails(db: Db, p: Providers, token: string, answers: unknown, photos: Photo[]): Promise<void> {
  const enquiry = await byToken(db, token);
  if (!enquiry) throw new NotFoundError('This link is not valid.');
  const parsed = InstallAnswersSchema.safeParse(answers);
  if (!parsed.success) throw new InstallError('Please check your answers – something is missing or not quite right.');
  const real = validatePhotos(photos, enquiry.photoKeys.length);
  const keys = await storePhotos(db, p, enquiry, real);
  await withTenant(db, enquiry.engineerId, (tx) =>
    tx
      .update(enquiries)
      .set({ installAnswers: parsed.data, photoKeys: [...enquiry.photoKeys, ...keys], updatedAt: new Date() })
      .where(eq(enquiries.id, enquiry.id)),
  );
  // Refresh the summary (and big-job flag) now the boiler details are in.
  const eng = await findEngineerById(db, enquiry.engineerId);
  if (eng) await applyReading(db, p, eng, enquiry.id, systemClock);
}

/** Photos only, for boiler jobs that aren't a new-boiler quote (no questions to answer). */
export async function saveBoilerPhotos(db: Db, p: Providers, token: string, photos: Photo[]): Promise<void> {
  const enquiry = await byToken(db, token);
  if (!enquiry) throw new NotFoundError('This link is not valid.');
  const real = validatePhotos(photos, enquiry.photoKeys.length);
  const keys = await storePhotos(db, p, enquiry, real);
  await withTenant(db, enquiry.engineerId, (tx) =>
    tx.update(enquiries).set({ photoKeys: [...enquiry.photoKeys, ...keys], updatedAt: new Date() }).where(eq(enquiries.id, enquiry.id)),
  );
}

export async function getInstallPage(db: Db, token: string) {
  const enquiry = await byToken(db, token);
  if (!enquiry) return null;
  const eng = await findEngineerById(db, enquiry.engineerId);
  if (!eng) return null;
  return {
    businessName: eng.businessName,
    ownerFirstName: eng.branding.ownerFirstName,
    photoCount: enquiry.photoKeys.length,
    isInstall: enquiry.jobType === 'install',
    photosOnly: isFeatureOn(eng, 'boilerPhotos') && enquiry.jobType !== 'install',
    boilerPhotos: isFeatureOn(eng, 'boilerPhotos'),
    answers: (enquiry.installAnswers as InstallAnswers | null) ?? null,
  };
}
