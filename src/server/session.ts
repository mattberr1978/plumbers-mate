import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { SESSION_COOKIE, SESSION_MAX_AGE, verifySessionToken } from './auth';
import { findEngineerById } from './enquiries';

export async function getSessionEngineer(): Promise<Engineer | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = await verifySessionToken(token);
  if (!id) return null;
  return findEngineerById(await getDb(), id);
}

export async function requireEngineer(): Promise<Engineer> {
  const eng = await getSessionEngineer();
  if (!eng) redirect('/login');
  return eng;
}

export async function setSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_MAX_AGE });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
