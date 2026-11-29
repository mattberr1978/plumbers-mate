import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { toZonedTime } from 'date-fns-tz';
import type { Db } from '@/db/client';
import { engineers } from '@/db/schema';
import { endOfLondonDay, presetHours, usualStart, windowFor, type PresetId } from '@/domain/availability';
import type { EngineerSettings } from '@/domain/types';
import type { Clock } from '@/domain/time';
import { findEngineerById } from './enquiries';

const TIME = /^([01]\d|2[0-3]):(00|30)$/;
const time = z.string().regex(TIME, 'Pick a time on the hour or half hour');
const day = z.object({ on: z.coerce.boolean(), from: time, to: time });

export const HoursFormSchema = z.object({
  days: z.array(day).length(7),
  ringThrough: z.coerce.boolean(),
  ringSeconds: z.coerce.number().int().min(10, 'Between 10 and 40 seconds').max(40, 'Between 10 and 40 seconds'),
  digestTime: time,
  urgentAlert: z.coerce.boolean(),
  /** Only sent by the form while the bigJobAlert feature is on; missing means leave the saved choice alone. */
  bigJobAlert: z.coerce.boolean().optional(),
  /** Only sent while the reviewRequest feature is on; missing means leave the saved link alone. Blank clears it. */
  reviewLink: z
    .string()
    .trim()
    .max(300, 'That link is too long')
    .refine((v) => v === '' || /^https:\/\/[^\s]+$/.test(v), 'The link should start with https://')
    .optional(),
});
export type HoursForm = z.infer<typeof HoursFormSchema>;

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Merge only the changed keys into settings in the database, so concurrent writers (e.g. the digest) aren't undone. */
async function update(db: Db, engId: string, patch: (s: EngineerSettings) => Partial<EngineerSettings>) {
  const eng = await findEngineerById(db, engId);
  if (!eng) throw new Error('Engineer not found');
  await mergeSettings(db, engId, patch(eng.settings));
}

export async function mergeSettings(db: Db, engId: string, patch: Partial<EngineerSettings>) {
  await db
    .update(engineers)
    .set({ settings: sql`${engineers.settings} || ${JSON.stringify(patch)}::jsonb` })
    .where(eq(engineers.id, engId));
}

export async function saveHours(db: Db, engId: string, input: unknown): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const parsed = HoursFormSchema.safeParse(input);
  const errors: Record<string, string> = {};
  if (!parsed.success) {
    for (const i of parsed.error.issues) errors[i.path.slice(0, 2).join('.')] ??= i.message;
    return { ok: false, errors };
  }
  const f = parsed.data;
  f.days.forEach((d, i) => {
    if (d.on && mins(d.to) <= mins(d.from)) errors[`days.${i}`] = 'Finish time must be after the start time';
  });
  if (Object.keys(errors).length) return { ok: false, errors };

  // One window per distinct time range, listing the days that use it.
  const windows: EngineerSettings['answeringHours'] = [];
  f.days.forEach((d, i) => {
    if (!d.on) return;
    const w = windows.find((x) => x.from === d.from && x.to === d.to);
    if (w) w.days.push(i);
    else windows.push({ days: [i], from: d.from, to: d.to });
  });
  await update(db, engId, (s) => {
    const next = { ...s, answeringHours: windows };
    return {
      answeringHours: windows,
      workdays: f.days.flatMap((d, i) => (d.on ? [i] : [])),
      callbackFrom: usualStart(next) ?? s.callbackFrom,
      ringThrough: f.ringThrough,
      ringSeconds: f.ringSeconds,
      digestTime: f.digestTime,
      urgentAlert: f.urgentAlert,
      ...(f.bigJobAlert === undefined ? {} : { bigJobAlert: f.bigJobAlert }),
      ...(f.reviewLink === undefined ? {} : { reviewLink: f.reviewLink }),
    };
  });
  return { ok: true };
}

export function hoursFormFrom(s: EngineerSettings): HoursForm {
  return {
    days: Array.from({ length: 7 }, (_, i) => {
      const w = windowFor(i, s);
      return w ? { on: true, from: w.from, to: w.to } : { on: false, from: '09:00', to: '17:00' };
    }),
    ringThrough: s.ringThrough,
    ringSeconds: s.ringSeconds,
    digestTime: s.digestTime,
    urgentAlert: s.urgentAlert,
    bigJobAlert: s.bigJobAlert !== false,
    reviewLink: s.reviewLink ?? '',
  };
}

/** One-tap hours: replace the weekly hours with a ready-made set. */
export async function savePreset(db: Db, engId: string, id: PresetId): Promise<void> {
  const hours = presetHours(id);
  await update(db, engId, (s) => ({
    answeringHours: hours,
    workdays: [...new Set(hours.flatMap((w) => w.days))].sort(),
    callbackFrom: usualStart({ ...s, answeringHours: hours }) ?? s.callbackFrom,
  }));
}

/** Free / busy last until midnight tonight (London); normal clears it. */
export async function setOverride(db: Db, engId: string, mode: 'free' | 'busy' | 'normal', clock: Clock): Promise<void> {
  const now = clock.now();
  await update(db, engId, () => ({ override: mode === 'normal' ? null : { mode, until: endOfLondonDay(now).toISOString() } }));
}

function londonToday(now: Date): string {
  const z = toZonedTime(now, 'Europe/London');
  return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
}

export async function setAway(db: Db, engId: string, until: string | null, clock: Clock): Promise<{ ok: boolean; error?: string }> {
  if (until !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until <= londonToday(clock.now()))) return { ok: false, error: 'Pick a date after today' };
  await update(db, engId, () => ({ away: until ? { until } : null }));
  return { ok: true };
}
