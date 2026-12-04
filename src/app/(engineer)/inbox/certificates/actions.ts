'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { POSITION_LABEL, blankAppliance, blankInstallation, blankService, copyAppliance, skipUninspected, type Appliance, type ReceivedPosition, type RecordKind, type PassFail, type Signature, type YesNo, type YesNoNa } from '@/domain/gsr';
import { normalisePhone } from '@/domain/phone';
import { addressParts, formatAddress } from '@/domain/customer';
import { tidyPostcode } from '@/server/customers';
import { systemClock } from '@/domain/time';
import { CertificateError, correctRecord, startRecord, updateRecord } from '@/server/certificates';
import { requireEngineer } from '@/server/session';

const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');
const yn = (f: FormData, k: string): YesNo => { const v = f.get(k); return v === 'yes' || v === 'no' ? v : null; };
const pf = (f: FormData, k: string): PassFail => { const v = f.get(k); return v === 'pass' || v === 'fail' || v === 'na' ? v : null; };
const ynn = (f: FormData, k: string): YesNoNa => { const v = f.get(k); return v === 'yes' || v === 'no' || v === 'na' ? v : null; };
const position = (f: FormData): ReceivedPosition | null => { const v = f.get('receivedByPosition'); return typeof v === 'string' && v in POSITION_LABEL ? (v as ReceivedPosition) : null; };
/** Address boxes from the form, postcode tidied ("se129xx" → "SE12 9XX"). */
const boxes = (f: FormData, prefix: string) => { const a = addressParts(f, prefix); return { ...a, postcode: tidyPostcode(a.postcode) ?? '' }; };
const base = (id: string) => `/inbox/certificates/${id}`;
const fail = (path: string, e: unknown): never => {
  if (e instanceof CertificateError) redirect(`${path}?error=${encodeURIComponent(e.message)}`);
  throw e;
};

export async function startAction(customerId: string | null, propertyId: string | null, kind: RecordKind = 'landlord') {
  const eng = await requireEngineer();
  const d = await startRecord(await getDb(), eng, { customerId: customerId ?? undefined, propertyId: propertyId ?? undefined, kind }, systemClock).catch((e) => fail('/inbox/certificates', e));
  redirect(base(d.id));
}

export async function detailsAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  const rawPhone = str(form, 'phone');
  const phone = rawPhone ? normalisePhone(rawPhone) ?? rawPhone.replace(/[\s\-().]/g, '') : '';
  try {
    await updateRecord(await getDb(), eng, id, (r) => {
      r.landlordName = str(form, 'landlordName');
      if (form.has('ll_line1')) { r.landlordAddressParts = boxes(form, 'll_'); r.landlordAddress = formatAddress(r.landlordAddressParts); }
      if (form.has('pr_line1')) { r.propertyAddressParts = boxes(form, 'pr_'); r.propertyAddress = formatAddress(r.propertyAddressParts); }
      r.checkDate = str(form, 'checkDate');
      if (r.kind && r.kind !== 'landlord') r.nextDue = str(form, 'nextDue') || undefined;
      if (r.kind !== 'service') r.ref = str(form, 'ref');
      if (!r.kind || r.kind === 'landlord') {
        r.ownerName = str(form, 'ownerName') || undefined;
        r.tenantName = str(form, 'tenantName') || undefined;
        const t = str(form, 'tenantPhone');
        r.tenantPhone = t ? normalisePhone(t) ?? t.replace(/[\s\-().]/g, '') : undefined;
      }
    }, { customerPhone: phone || null, customerEmail: str(form, 'email') || null });
  } catch (e) { fail(`${base(id)}/details`, e); }
  redirect(base(id));
}

const parseSignature = (raw: string): Signature | null => {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v) || v.length > 60) return null;
    const ok = v.every((s) => Array.isArray(s) && s.length <= 2000 && s.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1)));
    return ok && v.length ? (v as Signature) : null;
  } catch { return null; }
};

export async function applianceAction(id: string, n: string, form: FormData) {
  const eng = await requireEngineer();
  const a: Appliance = skipUninspected({
    ...blankAppliance(),
    location: str(form, 'location'), type: str(form, 'type'), make: str(form, 'make'), model: str(form, 'model'), flueType: str(form, 'flueType'),
    pressureMbar: str(form, 'pressureMbar'), heatInputKw: str(form, 'heatInputKw'), co: str(form, 'co'), co2: str(form, 'co2'), ratio: str(form, 'ratio'),
    landlordsAppliance: yn(form, 'landlordsAppliance'), inspected: yn(form, 'inspected'), safetyDeviceCorrect: yn(form, 'safetyDeviceCorrect'),
    ventilationSatisfactory: yn(form, 'ventilationSatisfactory'), flueVisual: pf(form, 'flueVisual'), flueFlow: pf(form, 'flueFlow'),
    serviced: yn(form, 'serviced'), safeToUse: yn(form, 'safeToUse'), defects: str(form, 'defects'),
    visualOnly: yn(form, 'visualOnly'), coHigh: str(form, 'coHigh'), co2High: str(form, 'co2High'), ratioHigh: str(form, 'ratioHigh'), remedial: str(form, 'remedial'),
  });
  try {
    await updateRecord(await getDb(), eng, id, (r) => { const i = Number(n); if (Number.isInteger(i) && r.appliances[i]) r.appliances[i] = a; else r.appliances.push(a);
      if (r.kind === 'service') r.service = { ...blankService(), cleaned: yn(form, 'cleaned'), seals: yn(form, 'seals'), burner: yn(form, 'burner'), heatExchanger: yn(form, 'heatExchanger'), condensate: yn(form, 'condensate') };
    });
  } catch (e) { fail(`${base(id)}/appliance/${n}`, e); }
  redirect(base(id));
}

export async function removeApplianceAction(id: string, n: number) {
  const eng = await requireEngineer();
  try { await updateRecord(await getDb(), eng, id, (r) => { r.appliances.splice(n, 1); }); } catch (e) { fail(base(id), e); }
  redirect(base(id));
}

/** "Copy appliance": add another one like it and open it to fill in where it is and the checks. */
export async function copyApplianceAction(id: string, n: number) {
  const eng = await requireEngineer();
  let at = -1;
  try {
    await updateRecord(await getDb(), eng, id, (r) => { const a = r.appliances[n]; if (a) { r.appliances.push(copyAppliance(a)); at = r.appliances.length - 1; } });
  } catch (e) { fail(base(id), e); }
  redirect(at >= 0 ? `${base(id)}/appliance/${at}` : base(id));
}

export async function installationAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  try {
    await updateRecord(await getDb(), eng, id, (r) => {
      r.installation = { ...blankInstallation(), tightness: pf(form, 'tightness'), emergencyValveAccessible: yn(form, 'emergencyValveAccessible'), bonding: yn(form, 'bonding'), pipeworkVisualOk: yn(form, 'pipeworkVisualOk'), coAlarm: yn(form, 'coAlarm'), smokeAlarm: ynn(form, 'smokeAlarm') };
      r.notes = str(form, 'notes');
      r.warningNoticeIssued = yn(form, 'warningNoticeIssued');
    });
  } catch (e) { fail(`${base(id)}/installation`, e); }
  redirect(base(id));
}

export async function signAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  try {
    await updateRecord(await getDb(), eng, id, (r) => { r.engineerSignature = parseSignature(str(form, 'engineer')) ?? r.engineerSignature; r.customerSignature = parseSignature(str(form, 'customer')) ?? r.customerSignature;
      if (r.kind !== 'service') { r.receivedByName = str(form, 'receivedByName'); r.receivedByPosition = position(form); }
    });
  } catch (e) { fail(`${base(id)}/sign`, e); }
  revalidatePath(base(id));
  redirect(base(id));
}

export async function correctAction(id: string) {
  const eng = await requireEngineer();
  const d = await correctRecord(await getDb(), eng, id, systemClock).catch((e) => fail(`/inbox/documents/${id}`, e));
  redirect(base(d.id));
}
