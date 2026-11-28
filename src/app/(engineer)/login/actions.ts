'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { requestLoginCode, verifyLoginCode } from '@/server/auth';
import { clearSession, setSession } from '@/server/session';
import { demoLogin } from '@/server/demo';

export interface LoginState { step: 'mobile' | 'code'; mobile: string; error?: string }

export async function loginAction(prev: LoginState, form: FormData): Promise<LoginState> {
  const db = await getDb();
  const mobile = String(form.get('mobile') ?? prev.mobile).trim();
  if (prev.step === 'mobile') {
    if (!mobile) return { step: 'mobile', mobile, error: 'Enter your mobile number' };
    await requestLoginCode(db, getProviders(db), mobile, systemClock);
    return { step: 'code', mobile };
  }
  const token = await verifyLoginCode(db, mobile, String(form.get('code') ?? ''), systemClock);
  if (!token) return { step: 'code', mobile, error: 'That code didn’t work. Check the text or start again.' };
  await setSession(token);
  redirect('/inbox');
}

export async function logoutAction() {
  await clearSession();
  redirect('/login');
}

/** Demo mode only: open an engineer's inbox without a texted code. */
export async function demoLoginAction(engineerId: string) {
  const token = await demoLogin(await getDb(), engineerId);
  if (!token) redirect('/login');
  await setSession(token);
  redirect('/inbox');
}
