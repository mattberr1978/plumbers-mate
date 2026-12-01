/**
 * Landlord gas safety record (CP12): the form's shape, what must be answered before it can be finished,
 * and how it prints. Pure rules – no database. Nothing is ever pre-ticked "safe": every answer starts empty (null).
 */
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
}

export interface Installation {
  tightness: PassFail;
  emergencyValveAccessible: YesNo;
  bonding: YesNo;
  pipeworkVisualOk: YesNo;
  coAlarm: YesNo;
}

export interface GasSafetyRecord {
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
}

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
export function applianceProblems(a: Appliance): string[] {
  const p: string[] = [];
  if (!a.location.trim()) p.push('where it is');
  if (!a.type.trim()) p.push('what type it is');
  if (!a.make.trim()) p.push('the make');
  if (!a.model.trim()) p.push('the model');
  if (!a.flueType.trim()) p.push('the flue type');
  if (!a.pressureMbar.trim() && !a.heatInputKw.trim()) p.push('the pressure or heat input');
  const yn: [YesNo, string][] = [[a.landlordsAppliance, 'is it the landlord’s'], [a.inspected, 'inspected'], [a.safetyDeviceCorrect, 'safety device'], [a.ventilationSatisfactory, 'ventilation'], [a.serviced, 'serviced'], [a.safeToUse, 'safe to use']];
  for (const [v, label] of yn) if (v === null) p.push(label);
  if (a.flueVisual === null) p.push('flue visual check');
  if (a.flueFlow === null) p.push('flue flow / spillage test');
  if (a.safeToUse === 'no' && !a.defects.trim()) p.push('what the defect is and what was done');
  return p;
}

/** Everything that stops the record being finished (empty = ready to sign and send). */
export function recordProblems(r: GasSafetyRecord): string[] {
  const p: string[] = [];
  if (!r.landlordName.trim()) p.push('Landlord or agent name');
  if (!r.landlordAddress.trim()) p.push('Landlord or agent address');
  if (!r.propertyAddress.trim()) p.push('Property address');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checkDate)) p.push('Date of the check');
  if (r.appliances.length === 0) p.push('At least one appliance');
  r.appliances.forEach((a, i) => { const m = applianceProblems(a); if (m.length) p.push(`Appliance ${i + 1}: ${m.join(', ')}`); });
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

export const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Copying last year's record keeps only where the appliances are and what they are – never any result. */
export function copyForNextYear(old: GasSafetyRecord, checkDate: string): GasSafetyRecord {
  const r = blankRecord(checkDate);
  r.landlordName = old.landlordName; r.landlordAddress = old.landlordAddress; r.propertyAddress = old.propertyAddress;
  r.appliances = old.appliances.map((a) => ({ ...blankAppliance(), location: a.location, type: a.type, make: a.make, model: a.model, flueType: a.flueType }));
  return r;
}

const yn = (v: YesNo) => (v === 'yes' ? 'Yes' : v === 'no' ? 'No' : '—');
const pf = (v: PassFail) => (v === 'pass' ? 'Pass' : v === 'fail' ? 'Fail' : v === 'na' ? 'N/A' : '—');

/** The printed sections (heading + label/value rows) for the shared PDF template. */
export function recordSections(r: GasSafetyRecord): { heading: string; rows: [string, string][] }[] {
  const out: { heading: string; rows: [string, string][] }[] = [];
  out.push({ heading: 'Landlord or agent', rows: [['Name', r.landlordName], ['Address', r.landlordAddress]] });
  out.push({ heading: 'Check', rows: [['Date of check', longDate(r.checkDate)], ['Next check due by', longDate(nextDue(r.checkDate))], ...(r.replaces ? [['Corrects record', r.replaces] as [string, string]] : [])] });
  r.appliances.forEach((a, i) => {
    const reading = [a.co && `CO ${a.co} ppm`, a.co2 && `CO₂ ${a.co2}%`, a.ratio && `ratio ${a.ratio}`].filter(Boolean).join(', ');
    out.push({ heading: `Appliance ${i + 1} of ${r.appliances.length}`, rows: [
      ['Location', a.location], ['Type', a.type], ['Make and model', `${a.make} ${a.model}`.trim()], ['Landlord’s appliance', yn(a.landlordsAppliance)],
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

/** The record stored inside a document's content (null if there isn't one). */
export function gsrFromContent(content: Record<string, unknown>): GasSafetyRecord | null {
  const r = content.record as GasSafetyRecord | undefined;
  return r && Array.isArray(r.appliances) ? r : null;
}
