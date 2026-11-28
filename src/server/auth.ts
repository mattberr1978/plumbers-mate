import { and, desc, eq, gt, gte } from 'drizzle-orm';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { Db } from '@/db/client';
import { engineers, loginCodes, type Engineer } from '@/db/schema';
import { normalisePhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { config } from '@/config';
import { sendEngineerSms } from './enquiries';

export const SESSION_COOKIE = 'pm_session';
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5; // wrong guesses per engineer per window
const MAX_CODES = 3; // codes texted per engineer per window
const WINDOW_MS = 15 * 60 * 1000;
const SESSION_DAYS = 30;

const hash = (engId: string, code: string) => createHash('sha256').update(`${engId}:${code}`).digest('hex');
const secret = () => new TextEncoder().encode(config().SESSION_SECRET);

async function engineerByMobile(db: Db, mobile: string): Promise<Engineer | null> {
  const n = normalisePhone(mobile);
  if (!n) return null;
  const [row] = await db.select().from(engineers).where(eq(engineers.mobileNumber, n));
  return row ?? null;
}

/** Text a 6-digit login code to the engineer's own mobile. Unknown numbers silently get nothing. */
export async function requestLoginCode(db: Db, p: Providers, mobile: string, clock: Clock): Promise<void> {
  const eng = await engineerByMobile(db, mobile);
  if (!eng) return;
  const recent = await db.select({ id: loginCodes.id }).from(loginCodes).where(and(eq(loginCodes.engineerId, eng.id), gte(loginCodes.createdAt, new Date(clock.now().getTime() - WINDOW_MS))));
  if (recent.length >= MAX_CODES) return;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = clock.now();
  await db.insert(loginCodes).values({ engineerId: eng.id, codeHash: hash(eng.id, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), createdAt: now });
  await sendEngineerSms(db, p, eng, 'login_code', `Your ${eng.businessName} inbox code is ${code}. It expires in 10 minutes.`);
}

/** Swap a code for a session token. Codes are single use and burn after 5 wrong guesses. */
export async function verifyLoginCode(db: Db, mobile: string, code: string, clock: Clock): Promise<string | null> {
  const eng = await engineerByMobile(db, mobile);
  if (!eng) return null;
  const now = clock.now();
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.engineerId, eng.id), eq(loginCodes.used, false), gt(loginCodes.expiresAt, now)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!latest) return null;
  const windowCodes = await db.select({ attempts: loginCodes.attempts }).from(loginCodes).where(and(eq(loginCodes.engineerId, eng.id), gte(loginCodes.createdAt, new Date(now.getTime() - WINDOW_MS))));
  if (windowCodes.reduce((n, c) => n + c.attempts, 0) >= MAX_ATTEMPTS) return null;
  const given = Buffer.from(hash(eng.id, code.trim()));
  const stored = Buffer.from(latest.codeHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
    await db.update(loginCodes).set({ attempts: latest.attempts + 1 }).where(eq(loginCodes.id, latest.id));
    return null;
  }
  await db.update(loginCodes).set({ used: true }).where(eq(loginCodes.id, latest.id));
  return issueSession(eng.id);
}

export function issueSession(engineerId: string): Promise<string> {
  return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(engineerId).setIssuedAt().setExpirationTime(`${SESSION_DAYS}d`).sign(secret());
}

export async function verifySessionToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;
