import { eq, or, like } from 'drizzle-orm';
import { config } from '@/config';
import type { Db } from '@/db/client';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { engineers, type Engineer } from '@/db/schema';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { parseNewEngineer, slugFor, type NewEngineerField, type NewEngineerInput, type NewEngineerResult } from '@/domain/new-engineer';

export type AddEngineerResult = { ok: true; engineer: Engineer } | Extract<NewEngineerResult, { ok: false }>;

/**
 * Add a real engineer (the live copy's `npm run add-engineer`). No sample enquiries, no reviews, no
 * feature switches – new features stay off until Matt switches them on at /admin/features.
 */
export async function addEngineer(db: Db, input: NewEngineerInput): Promise<AddEngineerResult> {
  const parsed = parseNewEngineer(input);
  if (!parsed.ok) return parsed;
  const v = parsed.value;

  const clash = await db
    .select({ mobileNumber: engineers.mobileNumber, businessNumber: engineers.businessNumber })
    .from(engineers)
    .where(or(eq(engineers.mobileNumber, v.mobileNumber), eq(engineers.businessNumber, v.businessNumber)));
  if (clash.some((e) => e.businessNumber === v.businessNumber)) return { ok: false, errors: { businessNumber: 'That business number is already used by another engineer.' } };
  if (clash.some((e) => e.mobileNumber === v.mobileNumber)) return { ok: false, errors: { mobile: 'That mobile is already used by another engineer.' } };

  const base = slugFor(v.businessName);
  const taken = new Set((await db.select({ slug: engineers.slug }).from(engineers).where(or(eq(engineers.slug, base), like(engineers.slug, `${base}-%`)))).map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

  const days = [...new Set(v.answeringHours.flatMap((w) => w.days))].sort((a, b) => a - b);
  const earliest = v.answeringHours.map((w) => w.from).sort()[0];
  const [engineer] = await db
    .insert(engineers)
    .values({
      slug,
      businessName: v.businessName,
      gasSafeNumber: v.gasSafeNumber,
      businessNumber: v.businessNumber,
      mobileNumber: v.mobileNumber,
      basePostcode: v.basePostcode,
      settings: { ...DEFAULT_SETTINGS, answeringHours: v.answeringHours, workdays: days, callbackFrom: earliest, digestTime: earliest },
      branding: { ownerFirstName: v.ownerFirstName, areas: [], reviews: [] },
    })
    .returning();
  return { ok: true, engineer };
}

const FIELDS: NewEngineerField[] = ['businessName', 'ownerFirstName', 'mobile', 'businessNumber', 'basePostcode', 'gasSafeNumber', 'hours'];

/**
 * POST /api/admin/engineers – used by `npm run add-engineer` on Matt's laptop, so the details never sit
 * in the repo and the live database is only ever opened by the running app. Needs the admin password.
 */
export async function addEngineerRequest(db: Db, req: Request): Promise<Response> {
  const c = config();
  if (!isAdminAuthorized(req.headers.get('authorization'), c.ADMIN_PASSWORD)) {
    return Response.json({ error: 'Admin password needed' }, { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Plumbers Mate admin"' } });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return Response.json({ error: 'Send the engineer’s details as JSON' }, { status: 400 });
  const input: NewEngineerInput = {};
  for (const f of FIELDS) if (typeof body[f] === 'string') input[f] = body[f] as string;

  const r = await addEngineer(db, input);
  if (!r.ok) return Response.json({ errors: r.errors }, { status: 400 });
  const e = r.engineer;
  return Response.json(
    { id: e.id, slug: e.slug, businessName: e.businessName, login: `${c.APP_URL}/login`, website: `${c.APP_URL}/site/${e.slug}` },
    { status: 201 },
  );
}
