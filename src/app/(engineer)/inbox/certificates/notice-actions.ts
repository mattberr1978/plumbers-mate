'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import type { Signature } from '@/domain/gsr';
import { normalisePhone } from '@/domain/phone';
import { systemClock } from '@/domain/time';
import { ACTIONS, noticeProblems, type ActionTaken, type Classification } from '@/domain/warning';
import { CertificateError } from '@/server/certificates';
import { getNotice, startNotice, updateNotice } from '@/server/notices';
import { requireEngineer } from '@/server/session';

const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');
const noticePath = (id: string) => `/inbox/certificates/notice/${id}`;
const fail = (path: string, e: unknown): never => {
  if (e instanceof CertificateError) redirect(`${path}?error=${encodeURIComponent(e.message)}`);
  throw e;
};
const parseSignature = (raw: string): Signature | null => {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v) || v.length > 60) return null;
    const ok = v.every((s) => Array.isArray(s) && s.length <= 2000 && s.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1)));
    return ok && v.length ? (v as Signature) : null;
  } catch { return null; }
};

export async function startNoticeAction(recordId: string | null, applianceIndex: number | null) {
  const eng = await requireEngineer();
  const d = await startNotice(await getDb(), eng, { recordId: recordId ?? undefined, applianceIndex: applianceIndex ?? undefined }, systemClock).catch((e) => fail('/inbox/certificates', e));
  redirect(noticePath(d.id));
}

export async function saveNoticeAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  const rawPhone = str(form, 'phone');
  const phone = rawPhone ? normalisePhone(rawPhone) ?? rawPhone.replace(/[\s\-().]/g, '') : '';
  const cls = form.get('classification');
  const act = form.get('action');
  const refused = form.get('permissionRefused');
  try {
    await updateNotice(db, eng, id, (n) => {
      n.classification = cls === 'ID' || cls === 'AR' ? (cls as Classification) : null;
      n.customerName = str(form, 'customerName'); n.propertyAddress = str(form, 'propertyAddress'); n.date = str(form, 'date');
      n.location = str(form, 'location'); n.appliance = str(form, 'appliance'); n.whatsWrong = str(form, 'whatsWrong');
      n.action = typeof act === 'string' && act in ACTIONS ? (act as ActionTaken) : null;
      n.permissionRefused = refused === 'yes' ? true : refused === 'no' ? false : null;
      n.riddor = form.get('riddor') === 'on';
      n.engineerSignature = parseSignature(str(form, 'engineer')) ?? n.engineerSignature;
      n.customerSignature = parseSignature(str(form, 'customer')) ?? n.customerSignature;
    }, { customerPhone: phone || null, customerEmail: str(form, 'email') || null });
  } catch (e) { fail(noticePath(id), e); }
  const saved = await getNotice(db, eng.id, id);
  // Finished: on to sending. Not finished: stay here and say what's missing.
  redirect(saved && noticeProblems(saved.notice).length === 0 ? `/inbox/documents/${id}` : `${noticePath(id)}?saved=1`);
}
