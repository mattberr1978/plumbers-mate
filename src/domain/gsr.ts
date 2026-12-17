/**
 * Landlord gas safety record (CP12): the form's shape, what must be answered before it can be finished,
 * and how it prints. Pure rules – no database. Nothing is ever pre-ticked "safe": every answer starts empty (null).
 */
import type { AddressParts } from './customer';

export type YesNo = 'yes' | 'no' | null;
export type PassFail = 'pass' | 'fail' | 'na' | null;
export type Stroke = [number, number][]; // points on a 0–1 grid
export type Signature = Stroke[];

export interface Appliance {
  location: string;
  type: string;
  make: string;
  model: string;
  landlordsAppliance: YesNo;
  inspected: YesNo;
  flueType: string;
  /** Operating pressure (mbar) or heat input (kW) – at least one. */
  pressureMbar: string;
  heatInputKw: string;
  /** Combustion reading is optional. */
  co: string; co2: string; ratio: string;
  safetyDeviceCorrect: YesNo;
  ventilationSatisfactory: YesNo;
  flueVisual: PassFail;
  flueFlow: PassFail;
  serviced: YesNo;
  safeToUse: YesNo;
  defects: string;
  /** Added for the full-page record (R5). Optional so older drafts still open; blank = not answered. */
  /** Was it a visual inspection only? */
  visualOnly?: YesNo;
  /** High-fire combustion readings (the fields above are the low-fire, or only, reading). */
  coHigh?: string; co2High?: string; ratioHigh?: string;
  /** What was done about the defects (if kept separate from the defects themselves). */
  remedial?: string;
}

export interface Installation {
  tightness: PassFail;
  emergencyValveAccessible: YesNo;
  bonding: YesNo;
  pipeworkVisualOk: YesNo;
  coAlarm: YesNo;
  /** Smoke / fire alarm fitted and working (optional; not part of the five required checks). */
  smokeAlarm?: YesNoNa;
}

export type YesNoNa = 'yes' | 'no' | 'na' | null;
/** Who signed to say they received the record. */
export type ReceivedPosition = 'tenant' | 'landlord' | 'agent' | 'homeowner';
export const POSITION_LABEL: Record<ReceivedPosition, string> = { tenant: 'Tenant', landlord: 'Landlord', agent: 'Agent', homeowner: 'Homeowner' };

/** landlord = CP12 (default for older records), homeowner = same checks without the landlord, service = one boiler's service. */
export type RecordKind = 'landlord' | 'homeowner' | 'service';
export const KIND_LABEL: Record<RecordKind, string> = { landlord: 'Landlord gas safety record', homeowner: 'Homeowner gas safety record', service: 'Boiler service record' };
export const kindOf = (r: GasSafetyRecord): RecordKind => r.kind ?? 'landlord';

/** The service checklist for a boiler service record. */
export interface ServiceChecks { cleaned: YesNo; seals: YesNo; burner: YesNo; heatExchanger: YesNo; condensate: YesNo }
export const blankService = (): ServiceChecks => ({ cleaned: null, seals: null, burner: null, heatExchanger: null, condensate: null });
export const SERVICE_LABELS: [keyof ServiceChecks, string][] = [['cleaned', 'Boiler cleaned'], ['seals', 'Seals checked'], ['burner', 'Burner checked'], ['heatExchanger', 'Heat exchanger checked'], ['condensate', 'Condensate pipe and trap clear']];

export interface GasSafetyRecord {
  /** Missing on records made before homeowner and service records existed: those are landlord records. */
  kind?: RecordKind;
  /** Homeowner / service records: when the next check or service is due (optional). */
  nextDue?: string;
  service?: ServiceChecks;
  landlordName: string;
  landlordAddress: string;
  propertyAddress: string;
  /** The day of the check (YYYY-MM-DD). */
  checkDate: string;
  appliances: Appliance[];
  installation: Installation;
  warningNoticeIssued: YesNo;
  engineerSignature: Signature | null;
  /** Printed under the engineer's signature. */
  engineerName?: string;
  customerSignature: Signature | null;
  /** If this record corrects an earlier one: that record's number. */
  replaces?: string;
  /** Added for the full-page record (R5) – all optional, so older drafts open with them blank. */
  /** Gary's own job reference. */
  ref?: string;
  /** Free-text notes printed under the final checks. */
  notes?: string;
  /** Who received the record (the optional customer signature is theirs). */
  receivedByName?: string;
  receivedByPosition?: ReceivedPosition | null;
  /** Landlord records: who lives there (pre-filled from the property). Printed in the site box of the full-page record. */
  tenantName?: string;
  tenantPhone?: string;
  /** When a letting agent is the customer: the landlord they act for (printed). */
  ownerName?: string;
  /** The address boxes behind landlordAddress / propertyAddress, so the form can show them again. */
  landlordAddressParts?: AddressParts;
  propertyAddressParts?: AddressParts;
}

/** Tap-to-pick lists on the appliance form. Free text is still allowed. */
export const APPLIANCE_MAKES = ['Worcester Bosch', 'Vaillant', 'Ideal', 'Baxi', 'Viessmann', 'Glow-worm', 'Potterton', 'Alpha'];
export const APPLIANCE_TYPES = ['Combi boiler', 'System boiler', 'Regular boiler', 'Hob', 'Cooker', 'Fire', 'Water heater'];
export const FLUE_TYPES = ['Room sealed fan flue', 'Open flue', 'Flueless', 'Balanced flue'];

const notInspected = (a: Appliance) => a.inspected === 'no';

/** If an appliance wasn't inspected, the remaining checks don't apply: any answers given are cleared. */
export function skipUninspected(a: Appliance): Appliance {
  if (!notInspected(a)) return a;
  const b = blankAppliance();
  return { ...b, location: a.location, type: a.type, make: a.make, model: a.model, landlordsAppliance: a.landlordsAppliance, inspected: 'no', defects: a.defects };
}

/** "Copy appliance": another one like it (e.g. a second fire) – what it is, never where it is or any result. */
export const copyAppliance = (a: Appliance): Appliance => ({ ...blankAppliance(), type: a.type, make: a.make, model: a.model, flueType: a.flueType });

export const blankAppliance = (): Appliance => ({
  location: '', type: '', make: '', model: '', landlordsAppliance: null, inspected: null, flueType: '',
  pressureMbar: '', heatInputKw: '', co: '', co2: '', ratio: '', safetyDeviceCorrect: null, ventilationSatisfactory: null,
  flueVisual: null, flueFlow: null, serviced: null, safeToUse: null, defects: '',
});
export const blankInstallation = (): Installation => ({ tightness: null, emergencyValveAccessible: null, bonding: null, pipeworkVisualOk: null, coAlarm: null });
export const blankRecord = (checkDate: string): GasSafetyRecord => ({
  landlordName: '', landlordAddress: '', propertyAddress: '', checkDate, appliances: [], installation: blankInstallation(),
  warningNoticeIssued: null, engineerSignature: null, customerSignature: null,
});

/** What an appliance still needs answering, in plain words (empty = complete). */
export function applianceProblems(a: Appliance, kind: RecordKind = 'landlord'): string[] {
  const p: string[] = [];
  if (!a.location.trim()) p.push('where it is');
  if (!a.type.trim()) p.push('what type it is');
  if (notInspected(a)) {
    if (kind === 'landlord' && a.landlordsAppliance === null) p.push('is it the landlord’s');
    return p;
  }
  if (!a.make.trim()) p.push('the make');
  if (!a.model.trim()) p.push('the model');
  if (!a.flueType.trim()) p.push('the flue type');
  if (!a.pressureMbar.trim() && !a.heatInputKw.trim()) p.push('the pressure or heat input');
  const yn: [YesNo, string][] = [[a.landlordsAppliance, 'is it the landlord’s'], [a.inspected, 'inspected'], [a.safetyDeviceCorrect, 'safety device'], [a.ventilationSatisfactory, 'ventilation'], [a.serviced, 'serviced'], [a.safeToUse, 'safe to use']];
  for (const [v, label] of yn) if (v === null && !(kind !== 'landlord' && v === a.landlordsAppliance)) p.push(label);
  if (a.flueVisual === null) p.push('flue visual check');
  if (a.flueFlow === null) p.push('flue flow / spillage test');
  if (a.safeToUse === 'no' && !a.defects.trim()) p.push('what the defect is and what was done');
  return p;
}

/** What a service appliance still needs (empty = complete). */
export function serviceProblems(a: Appliance, s: ServiceChecks): string[] {
  const p: string[] = [];
  if (!a.location.trim()) p.push('where it is');
  if (!a.type.trim()) p.push('what type it is');
  if (!a.make.trim()) p.push('the make');
  if (!a.model.trim()) p.push('the model');
  for (const [k, label] of SERVICE_LABELS) if (s[k] === null) p.push(label.toLowerCase());
  if (!a.co.trim() && !a.co2.trim() && !a.ratio.trim()) p.push('a combustion reading');
  if (a.safeToUse === null) p.push('safe to use');
  if (a.safeToUse === 'no' && !a.defects.trim()) p.push('what the defect is and what was done');
  return p;
}

/** Everything that stops the record being finished (empty = ready to sign and send). */
export function recordProblems(r: GasSafetyRecord): string[] {
  const p: string[] = [];
  const kind = kindOf(r);
  if (kind === 'service') {
    if (!r.landlordName.trim()) p.push('Customer name');
    if (!r.propertyAddress.trim()) p.push('Property address');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checkDate)) p.push('Date of the service');
    if (r.appliances.length !== 1) p.push('Exactly one appliance (the boiler)');
    r.appliances.forEach((a) => { const m = serviceProblems(a, r.service ?? blankService()); if (m.length) p.push(`Boiler: ${m.join(', ')}`); });
    if (!hasInk(r.engineerSignature)) p.push('Your signature');
    return p;
  }
  if (!r.landlordName.trim()) p.push(kind === 'homeowner' ? 'Homeowner name' : 'Landlord or agent name');
  if (kind === 'landlord' && !r.landlordAddress.trim()) p.push('Landlord or agent address');
  if (!r.propertyAddress.trim()) p.push('Property address');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checkDate)) p.push('Date of the check');
  if (r.appliances.length === 0) p.push('At least one appliance');
  r.appliances.forEach((a, i) => { const m = applianceProblems(a, kind); if (m.length) p.push(`Appliance ${i + 1}: ${m.join(', ')}`); });
  const i = r.installation;
  const missing = [i.tightness, i.emergencyValveAccessible, i.bonding, i.pipeworkVisualOk, i.coAlarm].some((v) => v === null);
  if (missing) p.push('Installation checks (all five)');
  if (r.warningNoticeIssued === null) p.push('Warning notice issued: yes or no');
  if (!hasInk(r.engineerSignature)) p.push('Your signature');
  return p;
}

export const hasInk = (s: Signature | null | undefined) => !!s && s.some((st) => st.length > 1);

/** Is any appliance unsafe, or the tightness test failed? (Used to prompt for a warning notice.) */
export const anyUnsafe = (r: GasSafetyRecord) => r.appliances.some((a) => a.safeToUse === 'no') || r.installation.tightness === 'fail';

/** Next check due: 12 months after the check date, as YYYY-MM-DD (29 Feb rolls back to 28 Feb). */
export function nextDue(checkDate: string): string {
  const [y, m, d] = checkDate.split('-').map(Number);
  const ny = y + 1;
  const last = new Date(Date.UTC(ny, m, 0)).getUTCDate();
  return `${ny}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** When the next check is due: landlord records always 12 months on; others only if Gary chose a date. */
export function dueDate(r: GasSafetyRecord): string | null {
  if (kindOf(r) === 'landlord') return nextDue(r.checkDate);
  return r.nextDue && /^\d{4}-\d{2}-\d{2}$/.test(r.nextDue) ? r.nextDue : null;
}

export const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Copying last year's record keeps only where the appliances are and what they are – never any result. */
export function copyForNextYear(old: GasSafetyRecord, checkDate: string): GasSafetyRecord {
  const r = blankRecord(checkDate);
  if (old.kind) r.kind = old.kind;
  if (kindOf(old) === 'service') r.service = blankService();
  r.landlordName = old.landlordName; r.landlordAddress = old.landlordAddress; r.propertyAddress = old.propertyAddress;
  r.appliances = old.appliances.map((a) => ({ ...blankAppliance(), location: a.location, type: a.type, make: a.make, model: a.model, flueType: a.flueType }));
  return r;
}

const yn = (v: YesNo) => (v === 'yes' ? 'Yes' : v === 'no' ? 'No' : '—');
const pf = (v: PassFail) => (v === 'pass' ? 'Pass' : v === 'fail' ? 'Fail' : v === 'na' ? 'N/A' : '—');

/** The printed sections (heading + label/value rows) for the shared PDF template. */
export function recordSections(r: GasSafetyRecord): { heading: string; rows: [string, string][] }[] {
  const out: { heading: string; rows: [string, string][] }[] = [];
  const kind = kindOf(r);
  const due = dueDate(r);
  if (kind === 'landlord') out.push({ heading: 'Landlord or agent', rows: [['Name', r.landlordName], ['Address', r.landlordAddress], ...(r.ownerName?.trim() ? [['On behalf of landlord', r.ownerName.trim()] as [string, string]] : []), ...(r.tenantName?.trim() ? [['Tenant', r.tenantName.trim()] as [string, string]] : [])] });
  out.push({ heading: kind === 'service' ? 'Service' : 'Check', rows: [[kind === 'service' ? 'Date of service' : 'Date of check', longDate(r.checkDate)], ...(due ? [[kind === 'service' ? 'Next service due by' : 'Next check due by', longDate(due)] as [string, string]] : []), ...(r.replaces ? [['Corrects record', r.replaces] as [string, string]] : [])] });
  if (kind === 'service') return [...out, ...serviceSections(r)];
  r.appliances.forEach((a, i) => {
    if (notInspected(a)) {
      out.push({ heading: `Appliance ${i + 1} of ${r.appliances.length}`, rows: [
        ['Location', a.location], ['Type', a.type], ['Make and model', `${a.make} ${a.model}`.trim() || '—'], ...(kind === 'landlord' ? [['Landlord’s appliance', yn(a.landlordsAppliance)] as [string, string]] : []),
        ['Inspected', 'No – Not inspected, so no checks were done'], ['Notes', a.defects.trim() || '—'],
      ] });
      return;
    }
    const reading = [a.co && `CO ${a.co} ppm`, a.co2 && `CO₂ ${a.co2}%`, a.ratio && `ratio ${a.ratio}`].filter(Boolean).join(', ');
    out.push({ heading: `Appliance ${i + 1} of ${r.appliances.length}`, rows: [
      ['Location', a.location], ['Type', a.type], ['Make and model', `${a.make} ${a.model}`.trim()], ...(kind === 'landlord' ? [['Landlord’s appliance', yn(a.landlordsAppliance)] as [string, string]] : []),
      ['Inspected', yn(a.inspected)], ['Flue type', a.flueType],
      ['Pressure / heat input', [a.pressureMbar && `${a.pressureMbar} mbar`, a.heatInputKw && `${a.heatInputKw} kW`].filter(Boolean).join(' / ')],
      ...(reading ? [['Combustion reading', reading] as [string, string]] : []),
      ['Safety device correct', yn(a.safetyDeviceCorrect)], ['Ventilation satisfactory', yn(a.ventilationSatisfactory)],
      ['Flue visual check', pf(a.flueVisual)], ['Flue flow / spillage test', pf(a.flueFlow)], ['Serviced', yn(a.serviced)],
      ['SAFE TO USE', a.safeToUse === 'yes' ? 'YES' : a.safeToUse === 'no' ? 'NO – UNSAFE' : '—'],
      ['Defects and action taken', a.defects.trim() || 'None noted'],
    ] });
  });
  const i = r.installation;
  out.push({ heading: 'Installation', rows: [
    ['Gas tightness test', pf(i.tightness)], ['Emergency control valve accessible', yn(i.emergencyValveAccessible)], ['Protective equipotential bonding', yn(i.bonding)],
    ['Pipework visual check OK', yn(i.pipeworkVisualOk)], ['CO alarm fitted and tested', yn(i.coAlarm)], ['Warning notice issued', yn(r.warningNoticeIssued)],
  ] });
  out.push({ heading: 'Declaration', rows: [['Checks done', 'The checks required by regulation 26(9)(a) to (d) of the Gas Safety (Installation and Use) Regulations 1998 have been carried out on the appliances and flues listed above.']] });
  return out;
}

function serviceSections(r: GasSafetyRecord): { heading: string; rows: [string, string][] }[] {
  const a = r.appliances[0]; const sv = r.service ?? blankService();
  if (!a) return [];
  const reading = [a.co && `CO ${a.co} ppm`, a.co2 && `CO₂ ${a.co2}%`, a.ratio && `ratio ${a.ratio}`].filter(Boolean).join(', ');
  return [
    { heading: 'Boiler', rows: [['Location', a.location], ['Type', a.type], ['Make and model', `${a.make} ${a.model}`.trim()], ...(a.flueType ? [['Flue type', a.flueType] as [string, string]] : [])] },
    { heading: 'Service checklist', rows: [...SERVICE_LABELS.map(([k, label]) => [label, yn(sv[k])] as [string, string]), ['Readings', reading || '—'], ...(a.heatInputKw.trim() ? [['Gas rate (heat input)', `${a.heatInputKw.trim()} kW`] as [string, string]] : []), ['SAFE TO USE', a.safeToUse === 'yes' ? 'YES' : a.safeToUse === 'no' ? 'NO – UNSAFE' : '—'], ['Defects and action taken', a.defects.trim() || 'None noted']] },
  ];
}

/** The record stored inside a document's content (null if there isn't one). */
export function gsrFromContent(content: Record<string, unknown>): GasSafetyRecord | null {
  const r = content.record as GasSafetyRecord | undefined;
  return r && Array.isArray(r.appliances) ? r : null;
}

/** "4 Elm Road, Lee, SE12 9XX" → address "4 Elm Road, Lee" and postcode "SE12 9XX" (postcode blank if there isn't one at the end). */
export function splitPostcode(full: string): { address: string; postcode: string } {
  const m = full.trim().match(/^(.*?)[,\s]*\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/i);
  if (!m) return { address: full.trim(), postcode: '' };
  return { address: m[1].trim(), postcode: `${m[2]} ${m[3]}`.toUpperCase() };
}

/** A warning notice raised from this record, as much as we need to match it to an appliance. */
export interface LinkedNotice { number: string; location: string; appliance: string }

/** The warning notice issued for this appliance (matched on where it is and what it is), if any. */
export function noticeFor(a: Appliance, notices: LinkedNotice[]): string | null {
  const what = [a.type, a.make, a.model].filter(Boolean).join(' ').trim().toLowerCase();
  const n = notices.find((x) => x.location.trim().toLowerCase() === a.location.trim().toLowerCase() && x.appliance.trim().toLowerCase() === what)
    ?? notices.find((x) => x.location.trim().toLowerCase() === a.location.trim().toLowerCase());
  return n?.number ?? null;
}
