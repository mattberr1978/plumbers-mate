import { engineers } from '@/db/schema';
import { DEFAULT_SETTINGS, type Branding, type EngineerSettings } from '@/domain/types';
import type { Db } from '@/db/client';

export type EngineerInput = Omit<Partial<typeof engineers.$inferInsert>, 'settings' | 'branding'> & { settings?: Partial<EngineerSettings>; branding?: Partial<Branding> };

let n = 0;
export async function insertEngineer(db: Db, partial: EngineerInput = {}) {
  n++;
  const [row] = await db
    .insert(engineers)
    .values({
      slug: `eng-${n}-${Math.random().toString(36).slice(2, 7)}`,
      businessName: 'Gary Gas',
      gasSafeNumber: '000000',
      businessNumber: `+4477009${String(Math.floor(Math.random() * 99999)).padStart(5, '0')}`,
      mobileNumber: '+447700900200',
      basePostcode: 'SE12 8AA',
      ...partial,
      settings: { ...DEFAULT_SETTINGS, ...(partial.settings ?? {}) },
      branding: { ownerFirstName: 'Gary', areas: ['Lee'], reviews: [], ...(partial.branding ?? {}) },
    })
    .returning();
  return row;
}
